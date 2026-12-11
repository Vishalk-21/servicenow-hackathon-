# CareBridge ISOE Implementation & Upgrade Report

CareBridge AI delivers the Intelligent Support Orchestration Engine (ISOE) for Track 01 (Student Triage & Routing), connecting one natural-language conversation into a personalized support journey, interactive Support Map 2.0, 4-strategy What-If Support Simulator, Smart Waiting-Time Bridge, Intelligent Privacy Firewall, and multi-department Zero Dead-End Routing.

## Local setup and database

1. Install backend dependencies and start MongoDB (`mongodb://127.0.0.1:27017` by default):
   ```powershell
   cd backend
   python -m uvicorn app.main:app --port 8000
   ```
2. Install frontend dependencies and start Vite:
   ```powershell
   npm install
   npm run dev
   ```
3. Configure `.env` (never commit real secrets) with `GEMINI_API_KEY`, optional `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`), `DEMO_STAFF_PASSWORD`, optional `DEMO_ACADEMIC_STAFF_PASSWORD`, and `DEADLINE_SCHEDULER_KEY`.

## Major upgrades & innovations implemented

- **Landing & Design System (`index.html`, `src/styles.css`, `src/components.tsx`, `src/pages/Home.tsx`)**:
  - Proper HTML5 responsive viewport metadata and SVG brand favicon.
  - Original interactive `HeroIllustration` SVG showcasing Rahul Sharma connected to Academic, Financial Aid, Wellbeing, and Closed-Loop Recovery nodes.
  - Track 01 context strip (`+40%` referrals, `12 Depts`, `3 Weeks` typical wait), 4-pillar ISOE capabilities section, and one-click `"Try Rahul's Demo"` (`/support?demo=rahul`) shortcut.
  - Accessible `StatusBadge` components pairing Lucide icons with semantic workflow colors (never color alone).
- **Gemini AI & Context Extraction (`backend/app/gemini.py`, `backend/app/main.py`, `src/pages/Support.tsx`)**:
  - Updated default model to `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`) with retry handling.
  - Structured extraction of `intents`, `fee_deadline_days`, `requires_clarification`, `clarification_question`, `quick_replies`, and `relationships` (student-reported connections between concerns).
  - Purpose-specific `generate_department_summary` strictly scoped to department-allowed facts (never raw chat history), with deterministic fallback.
  - Multilingual English, Hindi, and Hinglish resilient fallback plus typing indicator and quick-reply chips.
- **Intelligent Support Journey Orchestrator & Simulator (`backend/app/orchestration.py`, `src/Journey.tsx`, `src/pages/Recommendations.tsx`)**:
  - NetworkX DAG validation (`dependency_order`) supporting `student`, `concern`, `milestone` (verified prerequisites), `action`, and `interim_support` nodes, plus `recommended_for`, `addresses`, `requires`, `reported_link`, `interim_support_for`, and `recovery_alternative` edges.
  - 4 simulation strategies (`balanced`, `earliest`, `online`, `fewer`) with interactive Strategy Cards and a side-by-side Comparison Table powered by `GET /api/v1/journeys/{journey_id}/pathways`.
  - Additional ISOE endpoints: `PATCH /api/v1/journeys/{journey_id}/preferences`, `POST /api/v1/journeys/{journey_id}/regenerate`, and `GET /api/v1/journeys/{journey_id}/interim-support`.
- **My Support Map 2.0 & Smart Waiting-Time Bridge (`src/Journey.tsx`)**:
  - Interactive zoom controls (`-`, `100%`, `+`), Graph View vs. Accessible List View toggle, relationship legend, parallel action badges, and `SupportMapDetailsDrawer` showing explanations, wait times, status, and shared summaries.
  - Visual Waiting-Time Bridge timeline distinguishing Day 0 submission, Day 1–2 optional interim resources, and estimated primary department appointments, with deadline-conflict alerts.
- **Intelligent Privacy Firewall (`src/pages/Review.tsx`, `src/pages/RequestDetail.tsx`)**:
  - 3-layer Privacy Firewall visual overview, Review-mode Support Map, granular fee-deadline sharing toggle, editable department summaries with character count and automatic consent invalidation on edit, Check/Lock sharing matrix, SHA-256 payload digest binding, and `GET /api/v1/requests/{request_id}/sharing-records` receipts on Request Detail.
- **Multi-Department Zero Dead-End Routing & Staff Console (`backend/app/main.py`, `src/RecoveryPanel.tsx`, `src/pages/Staff.tsx`)**:
  - Policy-driven `FALLBACK_DEPARTMENTS` routing across all departments via `GET /api/v1/requests/{request_id}/assignments/{department_id}/recovery-options`.
  - Staff demonstration console supports scoped deadline checks (`POST /api/v1/staff/demo/run-deadline-check`), missed-response simulation, and optional student-visible staff notes/decline reasons.

## Verified test & evaluation summary

- **Vitest (`npm test`)**: 3/3 passed (`src/routing.test.ts`).
- **Production build (`npm run build`)**: TypeScript (`tsc -b`) and Vite production bundle succeeded.
- **Backend Pytest (`python -m pytest -v`)**: 39/39 passed against MongoDB (`carebridge_integration_test`), including `test_pathways_sharing_records_and_academic_recovery`.
- **Playwright E2E (`npx playwright test`)**: 5/5 passed in Chrome (`offline Hinglish chat`, `Rahul submits two approved summaries`, `mobile service directory bypass`, `late financial referral recovers with fresh consent`, and `4-strategy comparison, Support Map list view, and sharing receipts`).
- **Synthetic Evaluation (`python evaluation/run.py`)**: 30/30 scenarios covered, 0 duplicate referrals, mean plan build time `0.218 ms` (synthetic fixture timing excluding API, MongoDB, and Gemini).
- **Live Gemini Smoke Check**: Verified against `gemini-3.5-flash-lite` structured output (`generate_reply` and `generate_department_summary`).
