from fastapi.testclient import TestClient
from app.main import app
from app.gemini import StudentReply
import pytest
import uuid
c=TestClient(app)

@pytest.fixture(autouse=True)
def disable_live_gemini(monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)

def test_multilingual_chat_and_off_topic(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'test-only')
    replies = iter([
        StudentReply(scope='support', reply='फीस सहायता के लिए वित्तीय सहायता कार्यालय मदद कर सकता है।', intents=['financial_support']),
        StudentReply(scope='off_topic', reply='Main CareBridge aur student support mein madad kar sakta hoon.', intents=[]),
    ])
    monkeypatch.setattr('app.main.generate_reply', lambda *args: next(replies))
    sid = c.post('/api/v1/chat/session').json()['session_id']
    hindi = c.post('/api/v1/chat/message', json={'session_id': sid, 'message': 'मुझे फीस में मदद चाहिए'}).json()
    assert hindi['source'] == 'gemini'
    assert hindi['detected_intents'][0]['intent'] == 'financial_support'
    unrelated = c.post('/api/v1/chat/message', json={'session_id': sid, 'message': 'Cricket score batao'}).json()
    assert unrelated['detected_intents'] == []
    assert unrelated['assistant_message'].startswith('Main CareBridge')
def test_multi_intent_and_consent():
    sid=c.post('/api/v1/chat/session').json()['session_id']
    result=c.post('/api/v1/chat/message',json={'session_id':sid,'message':'I cannot pay my fees and cannot concentrate on studies'}).json()
    assert {x['intent'] for x in result['detected_intents']}=={'financial_support','academic_support'}
    assert c.post('/api/v1/requests',json={'summaries':{'financial':'help'},'consent':False,'idempotency_key':'x'}).status_code==422
def test_safety_bypasses_routing():
    sid=c.post('/api/v1/chat/session').json()['session_id']
    result=c.post('/api/v1/chat/message',json={'session_id':sid,'message':'I do not feel safe and need immediate help'}).json()
    assert result['immediate_human_support'] is True and result['ready_for_recommendations'] is False

def test_hinglish_fallback_without_key():
    sid = c.post('/api/v1/chat/session').json()['session_id']
    response = c.post('/api/v1/chat/message', json={
        'session_id': sid, 'message': 'Meri fees bharne ke paise nahi hain aur padhai pe dhyan nahi lag raha',
    }).json()
    assert response['source'] == 'fallback'
    assert {item['intent'] for item in response['detected_intents']} == {'financial_support', 'academic_support'}

def test_mongodb_request_round_trip(monkeypatch):
    monkeypatch.setenv('DEMO_STAFF_PASSWORD', 'test-only-password')
    monkeypatch.setenv('DEMO_STAFF_DEPARTMENT', 'financial')
    staff = {'X-Demo-Staff': 'test-only-password'}
    assert c.get('/api/v1/ready').json()['database'] == 'mongodb'
    headers = {'X-Demo-Session': str(uuid.uuid4())}
    payload = {'summaries': {'financial': 'Synthetic request for fee guidance', 'academic': 'Synthetic request for study guidance'}, 'consent': True, 'idempotency_key': str(uuid.uuid4())}
    response = c.post('/api/v1/requests', json=payload, headers=headers)
    assert response.status_code == 201
    request = response.json()
    assert c.post('/api/v1/requests', json=payload, headers=headers).json() == request
    assignment = f"/api/v1/requests/{request['id']}/assignments/financial"
    assert c.post(assignment + '/follow-up', headers=headers).status_code == 200
    assert c.post(assignment + '/follow-up', headers=headers).status_code == 409
    assert c.patch(assignment, json={'status': 'Acknowledged'}, headers=headers).status_code == 403
    assert c.patch(assignment.replace('/financial', '/academic'), json={'status': 'Acknowledged'}, headers=staff).status_code == 403
    assert c.patch(assignment, json={'status': 'Completed'}, headers=staff).status_code == 409
    updated = c.patch(assignment, json={'status': 'Acknowledged'}, headers=staff)
    assert updated.status_code == 200
    assert len(updated.json()['assignments']) == 1
    exposed = next(row for row in c.get('/api/v1/staff/assignments', headers=staff).json() if row['id'] == request['id'])
    assert len(exposed['assignments']) == 1
    tracked = c.get('/api/v1/requests', headers=headers).json()[0]['assignments'][0]
    assert tracked['status'] == 'Acknowledged'
    assert [event['label'] for event in tracked['events']] == ['Submitted', 'Follow-up requested', 'Acknowledged']
    offer = c.patch(assignment, json={'status': 'Appointment offered'}, headers=staff)
    assert offer.status_code == 200
    assert offer.json()['assignments'][0]['appointment']['isSimulated'] is True
    assert c.get('/api/v1/requests', headers={'X-Demo-Session': str(uuid.uuid4())}).json() == []


def test_register_login_and_user_scoped_requests():
    email = f'student-{uuid.uuid4().hex[:8]}@example.edu'
    reg = c.post('/api/v1/auth/register', json={'name': 'Asha Verma', 'email': email, 'password': 'password123'})
    assert reg.status_code == 201
    token = reg.json()['token']
    assert reg.json()['user']['email'] == email
    assert c.post('/api/v1/auth/register', json={'name': 'Dup', 'email': email, 'password': 'password123'}).status_code == 409
    assert c.post('/api/v1/auth/login', json={'email': email, 'password': 'wrong'}).status_code == 401
    login = c.post('/api/v1/auth/login', json={'email': email, 'password': 'password123'})
    assert login.status_code == 200
    auth_headers = {'Authorization': f"Bearer {login.json()['token']}"}
    assert c.get('/api/v1/auth/me', headers=auth_headers).json()['user']['name'] == 'Asha Verma'

    # Schedule a request authenticated as Asha Verma (without any X-Demo-Session header)
    created = c.post(
        '/api/v1/requests',
        headers=auth_headers,
        json={'summaries': {'academic': 'Study planning guidance'}, 'consent': True, 'idempotency_key': uuid.uuid4().hex},
    )
    assert created.status_code == 201
    req_id = created.json()['id']
    assert c.get('/api/v1/requests', headers=auth_headers).json()[0]['id'] == req_id

    # Another user or anonymous session cannot see Asha's request
    other = c.post('/api/v1/auth/register', json={'name': 'Other', 'email': f'other-{uuid.uuid4().hex[:8]}@example.edu', 'password': 'password123'}).json()['token']
    assert c.get('/api/v1/requests', headers={'Authorization': f'Bearer {other}'}).json() == []
    assert c.get(f'/api/v1/requests/{req_id}', headers={'Authorization': f'Bearer {other}'}).status_code == 404
