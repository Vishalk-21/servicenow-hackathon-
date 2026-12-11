from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from threading import Lock
from time import monotonic
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from .auth import decode_token, hash_password, issue_token, verify_password
from .gemini import generate_department_summary, generate_reply
from .orchestration import JourneyInput, build_journey, compare_pathways
from .storage import init_storage

load_dotenv()
storage_mode, ping_storage, collection, journeys, drafts, users_col = init_storage()

Intent = Literal[
    'academic_support',
    'financial_support',
    'mental_wellbeing',
    'physical_health',
    'accommodation_support',
    'student_welfare',
    'career_guidance',
    'accessibility_support',
    'international_student_support',
    'administrative_support',
    'safety_support',
    'unknown',
]


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Concern(Strict):
    intent: Intent
    evidence: str = Field(max_length=240)
    confirmed: bool = False


class MessageIn(Strict):
    session_id: str
    message: str = Field(min_length=1, max_length=2000)


class ChatOut(Strict):
    source: Literal['gemini', 'fallback'] = 'fallback'
    fee_deadline_days: int | None = Field(default=None, ge=1, le=365)
    assistant_message: str = Field(max_length=800)
    detected_intents: list[Concern]
    requires_clarification: bool
    clarification_question: str | None = None
    quick_replies: list[str] = Field(max_length=5)
    relationships: list[dict] = Field(default_factory=list, max_length=4)
    immediate_human_support: bool = False
    human_review_required: bool = False
    ready_for_recommendations: bool = False
    wants_to_schedule: bool = False

    @model_validator(mode='after')
    def coherent(self):
        if self.immediate_human_support and self.ready_for_recommendations:
            raise ValueError('urgent flow cannot be recommendation-ready')
        if self.requires_clarification and not self.clarification_question:
            raise ValueError('question required')
        return self


class SessionOut(Strict):
    session_id: str
    created_at: datetime


class RecommendIn(Strict):
    intents: list[Intent]
    preference: str = 'No preference'


class RequestIn(Strict):
    summaries: dict[str, str]
    consent: bool
    idempotency_key: str
    journey_id: str | None = None
    journey_version: int | None = None
    approvals: dict[str, str] = Field(default_factory=dict)


app = FastAPI(
    title='CareBridge AI API',
    version='2.0.0',
    description='Intelligent Student Support Orchestration Engine (ISOE) demonstration API',
)
_origins = [o.strip().rstrip('/') for o in os.getenv('FRONTEND_ORIGIN', 'http://localhost:5173').split(',') if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_origin_regex=os.getenv('FRONTEND_ORIGIN_REGEX', r'https://.*\.(vercel\.app|onrender\.com)'),
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)
sessions: dict[str, dict] = {}
session_lock = Lock()
CHAT_SESSION_TTL_SECONDS = 1800


def prune_chat_sessions(now: float) -> None:
    expired = [session_id for session_id, session in sessions.items() if session['expires_at'] <= now]
    for session_id in expired:
        del sessions[session_id]


@app.exception_handler(PyMongoError)
async def database_error(request, exc):
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=503, content={'detail': 'Request storage is temporarily unavailable'})


DEPARTMENTS = [
    {
        'id': 'academic',
        'name': 'Academic Support Centre',
        'intents': ['academic_support'],
        'wait_days': 3,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Practical guidance for coursework, study planning and academic pressure.',
        'eligibility': 'Open to all enrolled students.',
    },
    {
        'id': 'financial',
        'name': 'Financial Aid Office',
        'intents': ['financial_support'],
        'wait_days': 7,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–16:30',
        'description': 'Guidance on university fees, scholarships and financial assistance options.',
        'eligibility': 'Open to enrolled students experiencing fee or funding difficulties.',
    },
    {
        'id': 'wellbeing',
        'name': 'Student Counselling Centre',
        'intents': ['mental_wellbeing'],
        'wait_days': 21,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Confidential conversations with qualified wellbeing professionals.',
        'eligibility': 'Open to all registered students; non-emergency care.',
    },
    {
        'id': 'health',
        'name': 'University Health Centre',
        'intents': ['physical_health'],
        'wait_days': 1,
        'ack_target_hours': 12,
        'modes': ['In person'],
        'hours': 'Mon–Sat, 8:00–18:00',
        'description': 'Campus healthcare, nursing support and physical health consultations.',
        'eligibility': 'Open to students with campus registration.',
    },
    {
        'id': 'accommodation',
        'name': 'Accommodation Office',
        'intents': ['accommodation_support'],
        'wait_days': 4,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Help with hostel, housing contracts, roommates and living concerns.',
        'eligibility': 'Open to campus residents and off-campus student tenants.',
    },
    {
        'id': 'welfare',
        'name': 'Student Welfare Office',
        'intents': ['student_welfare'],
        'wait_days': 2,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Student advocacy, practical hardship navigation and multi-issue coordination.',
        'eligibility': 'Open to all students seeking general welfare navigation.',
    },
    {
        'id': 'career',
        'name': 'Career Guidance Centre',
        'intents': ['career_guidance'],
        'wait_days': 5,
        'ack_target_hours': 48,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Career planning, internships, CV reviews and employability guidance.',
        'eligibility': 'Open to all current students and recent graduates.',
    },
    {
        'id': 'accessibility',
        'name': 'Accessibility & Disability Support',
        'intents': ['accessibility_support'],
        'wait_days': 4,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Reasonable exam and classroom adjustments and assistive learning support.',
        'eligibility': 'Open to students requesting learning or accessibility accommodations.',
    },
    {
        'id': 'international',
        'name': 'International Student Office',
        'intents': ['international_student_support'],
        'wait_days': 3,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Visa guidance, compliance questions and cultural transition support.',
        'eligibility': 'Open to international and exchange students.',
    },
    {
        'id': 'admin',
        'name': 'Student Administration Office',
        'intents': ['administrative_support'],
        'wait_days': 3,
        'ack_target_hours': 24,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Fri, 9:00–17:00',
        'description': 'Official transcripts, enrolment verification and student record updates.',
        'eligibility': 'Open to all current students.',
    },
    {
        'id': 'peer',
        'name': 'Peer Support Programme',
        'intents': ['mental_wellbeing'],
        'wait_days': 1,
        'ack_target_hours': 12,
        'modes': ['Online', 'In person'],
        'hours': 'Mon–Sat, 10:00–19:00',
        'description': 'Trained student peers offering non-clinical listening and campus signposting.',
        'eligibility': 'Optional peer support; not a substitute for professional care.',
    },
    {
        'id': 'safety',
        'name': 'Campus Safety & Human Assistance',
        'intents': ['safety_support'],
        'wait_days': 0,
        'ack_target_hours': 1,
        'modes': ['In person'],
        'hours': 'Always available (demo)',
        'description': 'Direct human help pathway for immediate safety concerns on campus.',
        'eligibility': 'Immediate pathway open to anyone on campus.',
    },
    {
        'id': 'financial-help',
        'name': 'Financial Assistance Help Desk',
        'intents': ['financial_support'],
        'wait_days': 1,
        'ack_target_hours': 12,
        'modes': ['Online'],
        'hours': 'Mon–Fri, 8:30–18:00',
        'description': 'Rapid initial guidance on fee payment options and application checklists.',
        'eligibility': 'Initial guidance desk; does not guarantee fee waiver approval.',
    },
]

FALLBACK_DEPARTMENTS: dict[str, list[str]] = {
    'financial': ['financial-help', 'welfare'],
    'financial-help': ['financial', 'welfare'],
    'academic': ['welfare', 'peer'],
    'wellbeing': ['peer', 'welfare'],
    'accommodation': ['welfare'],
    'health': ['welfare'],
    'career': ['academic', 'welfare'],
    'accessibility': ['academic', 'welfare'],
    'international': ['welfare', 'admin'],
    'admin': ['welfare'],
    'welfare': ['peer'],
    'peer': ['wellbeing', 'welfare'],
}

PATTERNS = {
    'financial_support': r'\b(?:fees?|money|financ\w*|pay(?:ing|ment|ments)?|scholarships?|tuition)\b',
    'academic_support': r'\b(?:study|studies|academic\w*|course\w*|concentrat\w*|exams?|grades?|focus)\b',
    'mental_wellbeing': r'\b(?:overwhelm\w*|stress\w*|anxious|anxiety|emotional|wellbeing|burnout)\b',
    'accommodation_support': r'\b(?:accommod\w*|hostels?|housing|roommates?|rent)\b',
    'physical_health': r'\b(?:physical health|pain|doctors?|nurses?|illness|medical)\b',
    'student_welfare': r'\b(?:welfare|social issues|hardship)\b',
    'career_guidance': r'\b(?:careers?|internships?|placements?|resume|cv)\b',
    'accessibility_support': r'\b(?:accessibility|disabilit\w*|accommodations for exams|dyslexia|adhd)\b',
    'international_student_support': r'\b(?:visas?|international student|passport)\b',
    'administrative_support': r'\b(?:transcripts?|enrolment|enrollment|student records)\b',
}


def _extract_deadline_days(message: str) -> int | None:
    match = re.search(
        r'(?:deadline|due|within|in)\s{0,12}?(?:is\s+in\s+)?\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\b',
        message,
        re.IGNORECASE,
    )
    if not match or not re.search(r'fees?|payment|financial|tuition|शुल्क|फीस', message, re.IGNORECASE):
        return None
    words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
    raw = match.group(1).lower()
    days = int(raw) if raw.isdigit() else words.index(raw) + 1
    return days if 1 <= days <= 365 else None


@app.get('/api/v1/health')
def health():
    return {'status': 'ok', 'demo_mode': os.getenv('DEMO_MODE', 'true').lower() == 'true'}


@app.get('/api/v1/ready')
def ready():
    ping_storage()
    return {'status': 'ready', 'database': storage_mode, 'gemini_configured': bool(os.getenv('GEMINI_API_KEY'))}


class RegisterIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginIn(Strict):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=1, max_length=128)


def _public_user(user: dict) -> dict:
    return {'id': user['id'], 'name': user['name'], 'email': user['email'], 'role': user.get('role', 'student')}


@app.post('/api/v1/auth/register', status_code=201)
def register_user(body: RegisterIn):
    email = body.email.strip().lower()
    if not re.match(r'^[^@\s]+@[^@\s]+\.[^@\s]+$', email):
        raise HTTPException(422, 'Please enter a valid email address')
    if users_col.find_one({'email': email}):
        raise HTTPException(409, 'An account with this email already exists')
    user = {
        '_id': str(uuid.uuid4()),
        'id': str(uuid.uuid4()),
        'name': body.name.strip(),
        'email': email,
        'password_hash': hash_password(body.password),
        'role': 'student',
        'createdAt': datetime.now(timezone.utc),
    }
    users_col.insert_one(user)
    return {'token': issue_token(user), 'user': _public_user(user)}


@app.post('/api/v1/auth/login')
def login_user(body: LoginIn):
    email = body.email.strip().lower()
    user = users_col.find_one({'email': email})
    if not user or not verify_password(body.password, user.get('password_hash', '')):
        raise HTTPException(401, 'Invalid email or password')
    return {'token': issue_token(user), 'user': _public_user(user)}


@app.post('/api/v1/auth/demo-rahul')
def demo_rahul_login():
    if os.getenv('DEMO_MODE', 'true').lower() != 'true':
        raise HTTPException(503, 'Demo access is disabled')
    email = 'rahul.sharma@example.edu'
    user = users_col.find_one({'email': email})
    if not user:
        user = {
            '_id': 'demo-rahul-sharma',
            'id': 'demo-rahul-sharma',
            'name': 'Rahul Sharma',
            'email': email,
            'password_hash': hash_password(str(uuid.uuid4())),
            'role': 'student',
            'createdAt': datetime.now(timezone.utc),
        }
        users_col.insert_one(user)
    return {'token': issue_token(user), 'user': _public_user(user)}


@app.get('/api/v1/auth/me')
def current_user(authorization: str = Header(default='')):
    if not authorization.startswith('Bearer '):
        raise HTTPException(401, 'Not signed in')
    payload = decode_token(authorization[7:].strip())
    if not payload:
        raise HTTPException(401, 'Session expired or invalid')
    return {'user': {'id': payload['sub'], 'name': payload['name'], 'email': payload['email'], 'role': payload.get('role', 'student')}}


@app.post('/api/v1/chat/session', response_model=SessionOut)
def new_session():
    sid = str(uuid.uuid4())
    now = monotonic()
    with session_lock:
        prune_chat_sessions(now)
        if len(sessions) >= 1000:
            raise HTTPException(429, 'Chat capacity reached. You can still use the service directory.')
        sessions[sid] = {'messages': [], 'concerns': [], 'expires_at': now + CHAT_SESSION_TTL_SECONDS, 'turns': 0}
    return SessionOut(session_id=sid, created_at=datetime.now(timezone.utc))


@app.post('/api/v1/chat/message', response_model=ChatOut)
def chat(body: MessageIn):
    with session_lock:
        now = monotonic()
        prune_chat_sessions(now)
        session = sessions.get(body.session_id)
        if session is None:
            raise HTTPException(404, 'Session not found')
        if session['turns'] >= 30:
            raise HTTPException(429, 'Chat turn limit reached. Start a new journey or use the directory.')
        session['turns'] += 1
        history = list(session['messages'])

    text = body.message.lower()
    hindi = bool(re.search(r'[\u0900-\u097f]', text))
    hinglish = bool(re.search(r'\b(mujhe|meri|mere|nahi|chahiye|batao|padhai|paise)\b', text))

    if os.getenv('GEMINI_API_KEY') and os.getenv('CAREBRIDGE_DISABLE_GEMINI') != 'true':
        try:
            result = generate_reply(body.message, history, DEPARTMENTS)
            urgent = result.scope == 'urgent' or bool(
                re.search(r'not feel safe|not safe|unsafe|immediate help|hurt myself|खुद को नुकसान|सुरक्षित नहीं|khud ko nuksan', text)
            )
            if urgent and result.scope != 'urgent':
                raise ValueError('Urgent input requires immediate support')
            with session_lock:
                if body.session_id in sessions:
                    sessions[body.session_id]['messages'] = (history + [{'student': body.message, 'assistant': result.reply}])[-4:]
                    if result.scope == 'support':
                        sessions[body.session_id]['concerns'] = list(result.intents)
            clarification_q = result.clarification_question if result.requires_clarification else None
            if result.requires_clarification and not clarification_q:
                clarification_q = 'Would you like to include all of these concerns in your plan?'
            schedule_intent = bool(result.wants_to_schedule or re.search(r'\b(?:schedule|book|submit|create request|appointment|fix meeting)\b', text))
            return ChatOut(
                source='gemini',
                assistant_message=result.reply,
                fee_deadline_days=result.fee_deadline_days if result.scope == 'support' else None,
                detected_intents=[Concern(intent=i, evidence='Student expressed a relevant concern') for i in result.intents]
                if result.scope == 'support'
                else [],
                requires_clarification=bool(result.requires_clarification and not urgent),
                clarification_question=None if urgent else clarification_q,
                quick_replies=[] if urgent else list(result.quick_replies),
                relationships=[rel.model_dump() for rel in result.relationships] if result.scope == 'support' else [],
                immediate_human_support=urgent,
                human_review_required=urgent,
                ready_for_recommendations=bool(result.scope == 'support' and result.intents and not result.requires_clarification and not urgent),
                wants_to_schedule=bool(schedule_intent and result.scope == 'support' and not urgent),
            )
        except Exception as exc:
            logging.getLogger(__name__).warning('Gemini request unavailable (%s, HTTP %s)', type(exc).__name__, getattr(exc, 'code', 'unknown'))

    if re.search(r'not feel safe|not safe|unsafe|immediate help|danger|hurt myself|खुद को नुकसान|सुरक्षित नहीं|khud ko nuksan', text):
        return ChatOut(
            assistant_message='Please use immediate human support. I have not contacted anyone on your behalf.',
            detected_intents=[Concern(intent='safety_support', evidence='Student requested immediate help')],
            requires_clarification=False,
            quick_replies=[],
            immediate_human_support=True,
            human_review_required=True,
        )

    found = [Concern(intent=k, evidence=f'Message contained information relevant to {k.replace("_", " ")}') for k, p in PATTERNS.items() if re.search(p, text)]
    deadline_days = _extract_deadline_days(body.message)
    detected_intents_set = {item.intent for item in found}
    relationships = []
    if 'financial_support' in detected_intents_set and 'academic_support' in detected_intents_set:
        relationships.append({
            'source_intent': 'financial_support',
            'target_intent': 'academic_support',
            'note': 'Reported financial stress affecting study focus',
        })

    if hindi or hinglish:
        local_patterns = {
            'financial_support': r'फीस|शुल्क|पैसे|आर्थिक|paise|paisa',
            'academic_support': r'पढ़ाई|पढाई|परीक्षा|padhai|parhai',
            'accommodation_support': r'हॉस्टल|छात्रावास',
        }
        found.extend(
            Concern(intent=intent, evidence='Student expressed a relevant concern')
            for intent, pattern in local_patterns.items()
            if intent not in detected_intents_set and re.search(pattern, text)
        )
        if hindi:
            reply = 'सुझाई गई सहायता श्रेणियाँ देखें और ज़रूरत हो तो उन्हें बदलें।' if found else 'मैं CareBridge और विश्वविद्यालय की सहायता सेवाओं के बारे में मदद कर सकता हूँ। कृपया सहायता की श्रेणी चुनें।'
        else:
            reply = 'Suggested support categories check karein aur zarurat ho to badlein.' if found else 'Main CareBridge aur university support mein madad kar sakta hoon. Support category chun sakte hain.'
        return ChatOut(
            assistant_message=reply,
            fee_deadline_days=deadline_days,
            detected_intents=found,
            requires_clarification=False,
            quick_replies=[],
            relationships=relationships,
            ready_for_recommendations=bool(found),
        )

    with session_lock:
        if body.session_id in sessions:
            prev_concerns = sessions[body.session_id].get('concerns', [])
            if found:
                sessions[body.session_id]['concerns'] = [x.intent for x in found]
        else:
            prev_concerns = []

    wants_schedule = bool(re.search(r'\b(?:schedule|book|submit|create request|appointment|fix meeting|track)\b', text))
    if not found and wants_schedule and prev_concerns:
        found = [Concern(intent=i, evidence='From earlier conversation') for i in prev_concerns]

    if not found:
        if wants_schedule:
            return ChatOut(
                assistant_message='I can help schedule a support request right here. First, tell me what kind of help you need (for example: fees, studies, accommodation, or wellbeing) or pick a category in the panel.',
                detected_intents=[],
                requires_clarification=False,
                quick_replies=['Schedule financial & academic help', 'I need help with fees', 'I am struggling with studies'],
                wants_to_schedule=False,
            )
        return ChatOut(
            assistant_message='I can help with CareBridge and university support. Choose a concern in the panel or tell me a bit more about what is happening.',
            detected_intents=[],
            requires_clarification=False,
            quick_replies=['I need help with fees', 'I am struggling with studies', 'I feel overwhelmed'],
        )
    labels = ', '.join(x.intent.replace('_', ' ') for x in found)
    needs_clarify = len(found) > 1 and not wants_schedule
    msg = (
        f'I prepared a quick-schedule card below for {labels}. Review your summary, check consent, and click "Schedule & Track Request" to send it straight to My Requests.'
        if wants_schedule
        else f'I understood {labels}. Please confirm or edit these concerns in the panel on the right, or schedule directly below.'
    )
    return ChatOut(
        assistant_message=msg,
        fee_deadline_days=deadline_days,
        detected_intents=found,
        requires_clarification=needs_clarify,
        clarification_question='Would you like support with all of these concerns?' if needs_clarify else None,
        quick_replies=(
            ['Schedule & track request', 'Yes, support for all', 'Online support preferred']
            if needs_clarify
            else (['Schedule & track request'] if not wants_schedule else [])
        ),
        relationships=relationships,
        ready_for_recommendations=len(found) == 1 or wants_schedule,
        wants_to_schedule=wants_schedule,
    )


@app.delete('/api/v1/chat/session', status_code=204)
def clear_session(session_id: str):
    with session_lock:
        sessions.pop(session_id, None)


@app.get('/api/v1/departments')
def departments():
    return DEPARTMENTS


@app.get('/api/v1/departments/{department_id}')
def department_details(department_id: str):
    for department in DEPARTMENTS:
        if department['id'] == department_id:
            return department
    raise HTTPException(404, 'Department not found')


@app.get('/api/v1/departments/{department_id}/availability')
def department_availability(department_id: str):
    department = department_details(department_id)
    return {
        'is_simulated': True,
        'wait_days': department['wait_days'],
        'ack_target_hours': department['ack_target_hours'],
        'modes': department['modes'],
        'hours': department['hours'],
    }


@app.post('/api/v1/routing/recommendations')
def recommend(body: RecommendIn):
    rows = []
    for intent in body.intents:
        choices = [d for d in DEPARTMENTS if intent in d['intents']]
        for d in choices:
            availability = max(0, 100 - d['wait_days'] * 4)
            pref = 100 if body.preference == 'No preference' or body.preference in d['modes'] else 40
            rows.append({
                **d,
                'matched_intent': intent,
                'score': round(0.6 * 100 + 0.25 * availability + 0.15 * pref, 1),
                'explanation': f"Recommended because the student confirmed {intent.replace('_', ' ')}.",
            })
    return {'recommendations': rows, 'coverage': [x for x in body.intents if any(x in d['intents'] for d in DEPARTMENTS)]}


def demo_owner(token: str) -> str:
    if os.getenv('DEMO_MODE', 'true').lower() != 'true':
        raise HTTPException(503, 'Demo access is disabled')
    try:
        return str(uuid.UUID(token))
    except ValueError:
        raise HTTPException(401, 'A valid demo session is required') from None


def resolve_owner(x_demo_session: str, authorization: str = '') -> str:
    if authorization.startswith('Bearer '):
        payload = decode_token(authorization[7:].strip())
        if not payload:
            raise HTTPException(401, 'Session expired or invalid. Please sign in again.')
        return f"user:{payload['sub']}"
    return demo_owner(x_demo_session)


PENDING = ['Submitted', 'Awaiting review']
POLICY_VERSION = '2.0'


@app.post('/api/v1/journeys/generate')
def generate_journey(body: JourneyInput, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    plan = build_journey(body, DEPARTMENTS)
    plan.update(id=uuid.uuid4().hex, version=1)
    journeys.insert_one({'_id': plan['id'], 'owner': owner, 'plan': plan, 'input': body.model_dump()})
    return plan


def owned_journey(journey_id, owner):
    document = journeys.find_one({'_id': journey_id, 'owner': owner})
    if document is None:
        raise HTTPException(404, 'Journey not found')
    return document


@app.get('/api/v1/journeys/{journey_id}')
def read_journey(journey_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    return owned_journey(journey_id, resolve_owner(x_demo_session, authorization))['plan']


@app.get('/api/v1/journeys/{journey_id}/pathways')
def list_pathways(journey_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    document = owned_journey(journey_id, owner)
    journey_input = JourneyInput.model_validate(document['input'])
    return {'currentStrategy': document['plan']['strategy'], 'pathways': compare_pathways(journey_input, DEPARTMENTS)}


@app.get('/api/v1/journeys/{journey_id}/interim-support')
def get_interim_support(journey_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    plan = owned_journey(journey_id, resolve_owner(x_demo_session, authorization))['plan']
    return {
        'interim': plan.get('interim', []),
        'selectedInterim': plan.get('selectedInterim', []),
        'deadlineConflict': plan.get('deadlineConflict', False),
        'feeDeadlineDays': plan.get('feeDeadlineDays'),
    }


class PreferencesPatch(Strict):
    version: int = Field(ge=1)
    concerns: list[str] | None = Field(default=None, min_length=1, max_length=12)
    preference: Literal['No preference', 'Online', 'In person'] | None = None
    fee_deadline_days: int | None = Field(default=None, ge=1, le=365)
    clear_deadline: bool = False


@app.patch('/api/v1/journeys/{journey_id}/preferences')
def update_preferences(journey_id: str, body: PreferencesPatch, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    document = owned_journey(journey_id, owner)
    if document['plan']['version'] != body.version:
        raise HTTPException(409, 'The journey changed. Refresh its current plan.')
    updated_input = dict(document['input'])
    if body.concerns is not None:
        updated_input['concerns'] = body.concerns
    if body.preference is not None:
        updated_input['preference'] = body.preference
    if body.clear_deadline:
        updated_input['fee_deadline_days'] = None
    elif body.fee_deadline_days is not None:
        updated_input['fee_deadline_days'] = body.fee_deadline_days
    validated = JourneyInput.model_validate(updated_input)
    plan = build_journey(validated, DEPARTMENTS)
    plan['selectedInterim'] = [item for item in document['plan'].get('selectedInterim', []) if any(r['id'] == item for r in plan['interim'])]
    plan.update(id=journey_id, version=body.version + 1)
    result = journeys.update_one(
        {'_id': journey_id, 'owner': owner, 'plan.version': body.version},
        {'$set': {'plan': plan, 'input': validated.model_dump()}},
    )
    if not result.modified_count:
        raise HTTPException(409, 'The journey changed. Refresh its current plan.')
    return plan


@app.post('/api/v1/journeys/{journey_id}/regenerate')
def regenerate_journey(journey_id: str, body: JourneyInput, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    document = owned_journey(journey_id, owner)
    current_version = document['plan']['version']
    plan = build_journey(body, DEPARTMENTS)
    plan.update(id=journey_id, version=current_version + 1)
    journeys.update_one({'_id': journey_id, 'owner': owner}, {'$set': {'plan': plan, 'input': body.model_dump()}})
    return plan


class PathwayInput(Strict):
    version: int = Field(ge=1)
    strategy: Literal['balanced', 'earliest', 'online', 'fewer']


def simulate_plan(document, body):
    if document['plan']['version'] != body.version:
        raise HTTPException(409, 'The journey changed. Refresh its current plan.')
    return build_journey(JourneyInput.model_validate({**document['input'], 'strategy': body.strategy}), DEPARTMENTS)


@app.post('/api/v1/journeys/{journey_id}/simulate')
def simulate_journey(journey_id: str, body: PathwayInput, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    return simulate_plan(owned_journey(journey_id, resolve_owner(x_demo_session, authorization)), body)


@app.post('/api/v1/journeys/{journey_id}/select-pathway')
def select_pathway(journey_id: str, body: PathwayInput, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    document = owned_journey(journey_id, owner)
    plan = simulate_plan(document, body)
    plan['selectedInterim'] = [
        item for item in document['plan'].get('selectedInterim', []) if any(resource['id'] == item for resource in plan['interim'])
    ]
    plan.update(id=journey_id, version=body.version + 1)
    result = journeys.update_one(
        {'_id': journey_id, 'owner': owner, 'plan.version': body.version},
        {'$set': {'plan': plan, 'input.strategy': body.strategy}},
    )
    if not result.modified_count:
        raise HTTPException(409, 'The journey changed. Refresh its current plan.')
    return plan


class InterimChoice(Strict):
    version: int = Field(ge=1)
    resource_id: str
    selected: bool


@app.post('/api/v1/journeys/{journey_id}/interim-support/select')
def select_interim(journey_id: str, body: InterimChoice, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    plan = owned_journey(journey_id, owner)['plan']
    if not any(resource['id'] == body.resource_id for resource in plan['interim']):
        raise HTTPException(422, 'This resource does not match your journey')
    selected = set(plan.get('selectedInterim', []))
    if body.selected:
        selected.add(body.resource_id)
    else:
        selected.discard(body.resource_id)
    plan.update(selectedInterim=sorted(selected), version=body.version + 1)
    result = journeys.update_one(
        {'_id': journey_id, 'owner': owner, 'plan.version': body.version},
        {'$set': {'plan': plan}},
    )
    if not result.modified_count:
        raise HTTPException(409, 'The journey changed. Refresh its current plan.')
    return plan


class PreviewInput(Strict):
    department_id: str
    journey_id: str | None = None
    request_id: str | None = None
    source_department: str | None = None
    include_deadline: bool = False


class ApprovalInput(Strict):
    summary: str = Field(min_length=1, max_length=400)
    consent: bool


def proposed_summary(department, days=None, confirmed_concerns=None):
    summaries = {
        'financial': 'Student requests guidance about university fee assistance and payment options.',
        'academic': 'Student requests support with academic workload and concentration difficulties.',
        'wellbeing': 'Student requests a conversation with a qualified wellbeing professional.',
        'financial-help': 'Student requests initial guidance about fee payment options and application steps.',
        'accommodation': 'Student requests guidance regarding university housing or hostel arrangements.',
        'welfare': 'Student requests general student welfare advocacy and practical navigation.',
        'health': 'Student requests a health consultation at the University Health Centre.',
        'career': 'Student requests guidance on career planning and employability options.',
        'accessibility': 'Student requests information about learning and exam accessibility adjustments.',
        'international': 'Student requests international student support regarding transition or visa queries.',
        'admin': 'Student requests administrative assistance with enrolment or student records.',
        'peer': 'Student requests an optional peer listening session alongside formal support.',
    }
    text = summaries.get(department['id'], f"Student requests guidance from {department['name']}.")
    if days and department['id'] in {'financial', 'financial-help'}:
        text += f' The student reports a fee payment deadline in {days} days.'
    if os.getenv('GEMINI_API_KEY') and os.getenv('CAREBRIDGE_DISABLE_GEMINI') != 'true':
        return generate_department_summary(department, confirmed_concerns or department['intents'], days, text)
    return text


@app.post('/api/v1/privacy/preview')
def preview_sharing(body: PreviewInput, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    owner = resolve_owner(x_demo_session, authorization)
    department = department_details(body.department_id)
    plan = None
    if body.journey_id:
        plan = owned_journey(body.journey_id, owner)['plan']
        allowed = {action['id'] for action in plan['actions']}
        if any(item['forService'] == 'wellbeing' for item in plan['interim']):
            allowed.add('peer')
        if body.department_id not in allowed:
            raise HTTPException(422, 'Department does not belong to this support pathway')
    if body.request_id:
        request = get_request(body.request_id, x_demo_session, authorization)
        source = next((a for a in request['assignments'] if a['departmentId'] == body.source_department), None)
        if not source or body.department_id not in eligible_recovery(source, request):
            raise HTTPException(409, 'This recovery alternative is unavailable')
        plan = request.get('journey')
    deadline = (plan or {}).get('feeDeadlineDays') if body.include_deadline and body.department_id in {'financial', 'financial-help'} else None
    summary = proposed_summary(department, deadline, (plan or {}).get('concerns'))
    return {
        'summary': summary,
        'included': department['intents'] + (['student_reported_fee_deadline'] if deadline else []),
        'excluded': ['raw_chat', 'unrelated_concerns', 'unapproved_contact_information'],
        'policyVersion': POLICY_VERSION,
        'purpose': f"Coordinate {department['name']} support",
    }


class SharingApproval(PreviewInput, ApprovalInput):
    pass


@app.post('/api/v1/privacy/approve')
def approve_sharing(body: SharingApproval, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    if not body.consent or not body.summary.strip():
        raise HTTPException(422, 'Explicit consent is required')
    preview = preview_sharing(PreviewInput.model_validate(body.model_dump(include=set(PreviewInput.model_fields))), x_demo_session, authorization)
    owner = resolve_owner(x_demo_session, authorization)
    approval = body.model_dump(exclude={'consent'})
    approval.update(
        owner=owner,
        policyVersion=POLICY_VERSION,
        included=preview['included'],
        journeyVersion=owned_journey(body.journey_id, owner)['plan']['version'] if body.journey_id else None,
    )
    digest = hashlib.sha256(json.dumps(approval, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    token = uuid.uuid4().hex
    drafts.insert_one({'_id': token, 'payload': approval, 'digest': digest, 'approvedAt': datetime.now(timezone.utc)})
    return {'approvalId': token, 'digest': digest}


def verify_approval(token, owner, department, summary, journey_id=None, version=None, request_id=None, source=None):
    record = drafts.find_one({'_id': token, 'payload.owner': owner})
    if record is None:
        raise HTTPException(422, 'Review and approve the exact information again')
    payload = record['payload']
    expected = {
        'department_id': department,
        'summary': summary,
        'journey_id': journey_id,
        'journeyVersion': version,
        'request_id': request_id,
        'source_department': source,
        'policyVersion': POLICY_VERSION,
    }
    if any(payload.get(key) != value for key, value in expected.items()):
        raise HTTPException(422, 'The approved information changed. Review and approve it again.')
    return {
        'digest': record['digest'],
        'approvedAt': record['approvedAt'],
        'policyVersion': POLICY_VERSION,
        'included': payload['included'],
    }


def new_assignment(department, summary, now, consent=None):
    dept_info = next((d for d in DEPARTMENTS if d['id'] == department), None)
    due_hours = dept_info.get('ack_target_hours', 24) if dept_info else 24
    return {
        'departmentId': department,
        'summary': summary,
        'status': 'Submitted',
        'responseDueAt': now + timedelta(hours=due_hours),
        'recoveryState': 'not_required',
        'consent': consent,
        'events': [{'label': 'Submitted', 'at': now}],
    }


@app.post('/api/v1/requests', status_code=201)
def create_request(body: RequestIn, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    if not body.consent:
        raise HTTPException(422, 'Explicit consent is required')
    owner = resolve_owner(x_demo_session, authorization)
    allowed = {d['id'] for d in DEPARTMENTS}
    if not body.summaries or any(d not in allowed or not 1 <= len(s.strip()) <= 400 for d, s in body.summaries.items()):
        raise HTTPException(422, 'Select valid departments and supply their approved summaries')
    if not 1 <= len(body.idempotency_key) <= 128:
        raise HTTPException(422, 'Invalid idempotency key')
    now = datetime.now(timezone.utc)
    key = f'{owner}:{body.idempotency_key}'
    prior = collection.find_one({'_id': key}, {'_id': 0, 'owner': 0})
    if prior:
        if {a['departmentId']: a['summary'] for a in prior['assignments'] if not a.get('recoveryFrom')} != body.summaries:
            raise HTTPException(409, 'This submission key is already associated with different information')
        return prior
    plan = None
    if body.journey_id:
        plan = owned_journey(body.journey_id, owner)['plan']
        if plan['version'] != body.journey_version:
            raise HTTPException(409, 'The journey changed. Review and approve the current plan.')
    approvals = {}
    if plan or body.approvals:
        approvals = {
            d: verify_approval(body.approvals.get(d), owner, d, s, body.journey_id, body.journey_version)
            for d, s in body.summaries.items()
        }
    document = {
        'owner': owner,
        'id': f'CB-{now.year}-{uuid.uuid4().hex[:12].upper()}',
        'createdAt': now,
        'consentedAt': now,
        'policyVersion': POLICY_VERSION,
        'journey': plan,
        'assignments': [new_assignment(d, s, now, approvals.get(d)) for d, s in body.summaries.items()],
    }
    return collection.find_one_and_update(
        {'_id': key},
        {'$setOnInsert': document},
        upsert=True,
        return_document=ReturnDocument.AFTER,
        projection={'_id': 0, 'owner': 0},
    )


@app.get('/api/v1/requests')
def list_requests(x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    return list(collection.find({'owner': resolve_owner(x_demo_session, authorization)}, {'_id': 0, 'owner': 0}).sort('createdAt', -1))


@app.get('/api/v1/requests/{request_id}')
def get_request(request_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    scope = {'owner': resolve_owner(x_demo_session, authorization), 'id': request_id}
    check_deadlines(scope, datetime.now(timezone.utc))
    request = collection.find_one(scope, {'_id': 0, 'owner': 0})
    if request is None:
        raise HTTPException(404, 'Request not found')
    return request


@app.get('/api/v1/requests/{request_id}/timeline')
def request_timeline(request_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    request = get_request(request_id, x_demo_session, authorization)
    return [{'departmentId': assignment['departmentId'], 'events': assignment.get('events', [])} for assignment in request['assignments']]


@app.get('/api/v1/requests/{request_id}/sharing-records')
def sharing_records(request_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    request = get_request(request_id, x_demo_session, authorization)
    records = []
    for assignment in request['assignments']:
        dept = next((d for d in DEPARTMENTS if d['id'] == assignment['departmentId']), None)
        records.append({
            'departmentId': assignment['departmentId'],
            'departmentName': dept['name'] if dept else assignment['departmentId'],
            'approvedSummary': assignment['summary'],
            'consent': assignment.get('consent'),
            'recoveryFrom': assignment.get('recoveryFrom'),
            'excludedCategories': ['raw_chat', 'unrelated_concerns', 'unapproved_contact_information'],
        })
    return {'requestId': request['id'], 'policyVersion': request.get('policyVersion', POLICY_VERSION), 'records': records}


class AssignmentUpdate(Strict):
    status: Literal[
        'Acknowledged',
        'Appointment offered',
        'Appointment confirmed',
        'Support in progress',
        'Completed',
        'Declined',
        'Cancelled',
    ]
    note: str | None = Field(default=None, max_length=240)


TRANSITIONS = {
    'Acknowledged': ['Submitted', 'Awaiting review'],
    'Appointment offered': ['Acknowledged'],
    'Appointment confirmed': ['Appointment offered'],
    'Support in progress': ['Acknowledged', 'Appointment confirmed'],
    'Completed': ['Support in progress'],
    'Declined': ['Submitted', 'Awaiting review', 'Acknowledged'],
    'Cancelled': ['Submitted', 'Awaiting review', 'Acknowledged', 'Appointment offered', 'Appointment confirmed', 'Support in progress'],
}


def staff_department(credential: str) -> str:
    secret = os.getenv('DEMO_STAFF_PASSWORD', '')
    department = os.getenv('DEMO_STAFF_DEPARTMENT', 'financial')
    if os.getenv('DEMO_MODE', 'true').lower() == 'true':
        if secret and hmac.compare_digest(credential.encode(), secret.encode()):
            return department
        academic_secret = os.getenv('DEMO_ACADEMIC_STAFF_PASSWORD', '')
        if academic_secret and hmac.compare_digest(credential.encode(), academic_secret.encode()):
            return 'academic'
    raise HTTPException(403, 'Staff access denied')


@app.get('/api/v1/staff/assignments')
def staff_assignments(x_demo_staff: str = Header(default='')):
    department = staff_department(x_demo_staff)
    return list(
        collection.find(
            {'assignments.departmentId': department},
            {'_id': 0, 'id': 1, 'createdAt': 1, 'assignments': {'$elemMatch': {'departmentId': department}}},
        )
    )


@app.patch('/api/v1/requests/{request_id}/assignments/{department_id}')
def update_assignment(request_id: str, department_id: str, body: AssignmentUpdate, x_demo_staff: str = Header(default='')):
    if staff_department(x_demo_staff) != department_id:
        raise HTTPException(403, 'Staff access denied')
    now = datetime.now(timezone.utc)
    fields: dict = {'assignments.$.status': body.status, 'assignments.$.updatedAt': now}
    if body.status == 'Appointment offered':
        fields['assignments.$.appointment'] = {'scheduledAt': now + timedelta(days=1), 'isSimulated': True}
    if body.status == 'Declined':
        fields['assignments.$.recoveryState'] = 'declined'
    if body.status == 'Acknowledged':
        fields['assignments.$.recoveryState'] = 'recovered'
    event = {'label': body.status, 'at': now}
    if body.note and body.note.strip():
        event['note'] = body.note.strip()
    updated = collection.find_one_and_update(
        {'id': request_id, 'assignments': {'$elemMatch': {'departmentId': department_id, 'status': {'$in': TRANSITIONS[body.status]}}}},
        {'$set': fields, '$push': {'assignments.$.events': event}},
        return_document=ReturnDocument.AFTER,
        projection={'_id': 0, 'id': 1, 'createdAt': 1, 'assignments': {'$elemMatch': {'departmentId': department_id}}},
    )
    if updated is None:
        raise HTTPException(409, 'Assignment is unavailable or cannot move to that status')
    return updated


@app.post('/api/v1/requests/{request_id}/assignments/{department_id}/follow-up')
def follow_up(request_id: str, department_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    now = datetime.now(timezone.utc)
    target = timedelta(minutes=int(os.getenv('DEMO_FOLLOW_UP_WAIT_MINUTES', '0')))
    cooldown = timedelta(minutes=int(os.getenv('DEMO_FOLLOW_UP_COOLDOWN_MINUTES', '30')))
    updated = collection.find_one_and_update(
        {
            'owner': resolve_owner(x_demo_session, authorization),
            'id': request_id,
            'createdAt': {'$lte': now - target},
            'assignments': {
                '$elemMatch': {
                    'departmentId': department_id,
                    'status': {'$in': ['Submitted', 'Awaiting review']},
                    '$or': [{'lastFollowUpAt': {'$exists': False}}, {'lastFollowUpAt': {'$lte': now - cooldown}}],
                }
            },
        },
        {
            '$set': {'assignments.$.lastFollowUpAt': now, 'assignments.$.updatedAt': now},
            '$push': {'assignments.$.events': {'label': 'Follow-up requested', 'at': now}},
        },
        return_document=ReturnDocument.AFTER,
        projection={'_id': 0, 'owner': 0},
    )
    if updated is None:
        raise HTTPException(409, 'Follow-up is unavailable or was requested recently')
    return updated


def check_deadlines(scope, now, only_department=None, simulated=False):
    criteria = {'status': {'$in': PENDING}, 'responseDueAt': {'$lte': now}, 'recoveryState': 'not_required'}
    if only_department:
        criteria['departmentId'] = only_department
    updated = 0
    for request in collection.find({**scope, 'assignments': {'$elemMatch': criteria}}, {'assignments.departmentId': 1}):
        for assignment in request['assignments']:
            department = assignment['departmentId']
            if only_department and department != only_department:
                continue
            result = collection.update_one(
                {'_id': request['_id'], 'assignments': {'$elemMatch': {**criteria, 'departmentId': department}}},
                {
                    '$set': {'assignments.$.recoveryState': 'overdue_detected', 'assignments.$.updatedAt': now},
                    '$push': {'assignments.$.events': {'label': 'Acknowledgement target missed', 'at': now, 'simulated': simulated}},
                },
            )
            updated += result.modified_count
    return updated


@app.post('/api/v1/internal/deadlines/check')
def run_deadline_check(x_scheduler_key: str = Header(default='')):
    secret = os.getenv('DEADLINE_SCHEDULER_KEY')
    if not secret or not hmac.compare_digest(secret.encode(), x_scheduler_key.encode()):
        raise HTTPException(403, 'Scheduler access denied')
    return {'updated': check_deadlines({}, datetime.now(timezone.utc))}


@app.post('/api/v1/staff/demo/{request_id}/miss-response')
def simulate_missed_response(request_id: str, x_demo_staff: str = Header(default='')):
    department = staff_department(x_demo_staff)
    request = collection.find_one({'id': request_id, 'assignments.departmentId': department})
    if not request:
        raise HTTPException(404, 'Assignment not found')
    assignment = next(a for a in request['assignments'] if a['departmentId'] == department)
    if not assignment.get('responseDueAt'):
        raise HTTPException(409, 'This existing request has no response target')
    clock = assignment['responseDueAt'] + timedelta(seconds=1)
    return {'updated': check_deadlines({'_id': request['_id']}, clock, department, True)}


@app.post('/api/v1/staff/demo/run-deadline-check')
def staff_run_deadline_check(advance_hours: int = 25, x_demo_staff: str = Header(default='')):
    department = staff_department(x_demo_staff)
    simulated_now = datetime.now(timezone.utc) + timedelta(hours=max(0, min(advance_hours, 168)))
    return {'updated': check_deadlines({}, simulated_now, department, True), 'department': department}


def eligible_recovery(assignment, request):
    if assignment['status'] not in PENDING + ['Declined']:
        return []
    if assignment.get('recoveryState', 'not_required') == 'not_required':
        return []
    attempted = {a['departmentId'] for a in request['assignments']}
    candidates = FALLBACK_DEPARTMENTS.get(assignment['departmentId'], ['welfare'])
    return [dept_id for dept_id in candidates if dept_id not in attempted]


@app.get('/api/v1/requests/{request_id}/assignments/{department_id}/recovery-options')
def recovery_options(request_id: str, department_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    request = get_request(request_id, x_demo_session, authorization)
    source = next((a for a in request['assignments'] if a['departmentId'] == department_id), None)
    if not source:
        raise HTTPException(404, 'Assignment not found')
    eligible_ids = eligible_recovery(source, request)
    options = []
    for dept_id in eligible_ids:
        dept = next((d for d in DEPARTMENTS if d['id'] == dept_id), None)
        if dept:
            options.append({
                'id': dept['id'],
                'name': dept['name'],
                'description': dept['description'],
                'wait_days': dept['wait_days'],
                'modes': dept['modes'],
                'reason': f"Approved fallback service if {department_id.replace('-', ' ')} is unavailable or overdue.",
            })
    return {
        'departmentId': department_id,
        'recoveryState': source.get('recoveryState', 'not_required'),
        'alternatives': options,
        'humanReviewAvailable': source.get('recoveryState') in {'overdue_detected', 'declined'},
    }


class RecoveryApproval(ApprovalInput):
    department_id: str
    approval_id: str


@app.post('/api/v1/requests/{request_id}/assignments/{department_id}/recovery')
def recover_assignment(request_id: str, department_id: str, body: RecoveryApproval, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    request = get_request(request_id, x_demo_session, authorization)
    source = next((a for a in request['assignments'] if a['departmentId'] == department_id), None)
    if not source or body.department_id not in eligible_recovery(source, request):
        raise HTTPException(409, 'This recovery option is unavailable')
    if not body.consent:
        raise HTTPException(422, 'Fresh consent is required')
    owner = resolve_owner(x_demo_session, authorization)
    consent = verify_approval(body.approval_id, owner, body.department_id, body.summary, request_id=request_id, source=department_id)
    now = datetime.now(timezone.utc)
    new = new_assignment(body.department_id, body.summary, now, consent)
    new['recoveryFrom'] = department_id
    result = collection.update_one(
        {
            'id': request_id,
            'owner': owner,
            '$and': [
                {'assignments.departmentId': {'$ne': body.department_id}},
                {
                    'assignments': {
                        '$elemMatch': {
                            'departmentId': department_id,
                            'status': {'$in': PENDING + ['Declined']},
                            'recoveryState': {'$in': ['overdue_detected', 'declined', 'human_review_requested']},
                        }
                    }
                },
            ],
        },
        [
            {
                '$set': {
                    'assignments': {
                        '$concatArrays': [
                            {
                                '$map': {
                                    'input': '$assignments',
                                    'as': 'assignment',
                                    'in': {
                                        '$cond': [
                                            {'$eq': ['$$assignment.departmentId', department_id]},
                                            {
                                                '$mergeObjects': [
                                                    '$$assignment',
                                                    {
                                                        'updatedAt': now,
                                                        'events': {
                                                            '$concatArrays': [
                                                                {'$ifNull': ['$$assignment.events', []]},
                                                                [{'label': 'Alternative referral approved', 'at': now}],
                                                            ]
                                                        },
                                                    },
                                                ]
                                            },
                                            '$$assignment',
                                        ]
                                    },
                                }
                            },
                            {'$literal': [new]},
                        ]
                    }
                }
            }
        ],
    )
    if not result.modified_count:
        raise HTTPException(409, 'This recovery option has already been used or is no longer available')
    return get_request(request_id, x_demo_session, authorization)


@app.post('/api/v1/requests/{request_id}/assignments/{department_id}/human-review')
def request_human_review(request_id: str, department_id: str, x_demo_session: str = Header(default=''), authorization: str = Header(default='')):
    now = datetime.now(timezone.utc)
    result = collection.update_one(
        {
            'id': request_id,
            'owner': resolve_owner(x_demo_session, authorization),
            'assignments': {
                '$elemMatch': {
                    'departmentId': department_id,
                    'status': {'$in': PENDING + ['Declined']},
                    'recoveryState': {'$in': ['overdue_detected', 'declined']},
                }
            },
        },
        {
            '$set': {'assignments.$.recoveryState': 'human_review_requested', 'assignments.$.updatedAt': now},
            '$push': {'assignments.$.events': {'label': 'Human review requested in demo', 'at': now}},
        },
    )
    if not result.modified_count:
        raise HTTPException(409, 'Human review is already requested or unavailable')
    return get_request(request_id, x_demo_session, authorization)
