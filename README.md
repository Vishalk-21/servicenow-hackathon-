# CareBridge AI

See [the ISOE implementation report](docs/innovation-implementation-report.md) for the upgraded demonstration, MongoDB changes, and environment setup.

CareBridge AI is a demonstration-ready student support navigation prototype for the ServiceNow Student Wellbeing Innovation Challenge (Track 01). It follows Rahul Sharma from one natural-language explanation through editable multi-intent understanding, explainable routing, minimum-necessary information sharing, explicit consent, and closed-loop tracking.

## Run the frontend

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Start MongoDB and the API before submitting or viewing fictional requests. The Vite development server proxies API requests to port 8000.

## Run the API

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
.venv/Scripts/uvicorn app.main:app --reload
```

OpenAPI is available at `http://localhost:8000/docs`. The API defaults to `mongodb://127.0.0.1:27017` and the `carebridge` database. To use another MongoDB instance, copy `.env.example` to `.env` and set the server-side `MONGODB_URI` and `MONGODB_DATABASE`. Keep credentials out of frontend variables.

## Verify locally

Run `python -m pytest` from `backend` with the backend dependencies installed and MongoDB running. Set `MONGODB_DATABASE=carebridge_integration_test` for tests. From the project root, run `npx playwright test` with the same Python environment active and Chrome available. Browser tests start their own API on port 8000 and frontend on 5179, use `carebridge_browser_test`, and disable live Gemini to keep the checks repeatable.

The synthetic cases measure regression coverage of fallback detection and routing on the included inputs. They do not measure live Gemini accuracy or real student outcomes.

## Four-minute demo

1. Open **Get Support** and enter: “My family is facing financial problems and I cannot concentrate on my studies because I am worried about paying my college fees.”
2. Confirm the two extracted concerns and choose a support preference.
3. Inspect **My Support Map** and the reasons for the Financial Aid Office and Academic Support Centre.
4. Review the independent summaries, edit one, check explicit consent, and submit.
5. Set `DEMO_STAFF_PASSWORD` in your local `.env` and restart the backend. Open `/staff/demo`, enter that password, and acknowledge the Financial Aid assignment. Return to tracking to see the timestamped update. The staff password grants access only to the department configured by `DEMO_STAFF_DEPARTMENT`.
6. Demonstrate resilience from **University services**, which works without AI.

## Honest prototype boundaries

- All people, services, availability and requests are fictional.
- No real department, appointment or emergency service is contacted.
- The chat replies through Gemini in the student's language when the server has a valid `GEMINI_API_KEY`. Set `GEMINI_MODEL` to override the default. Put credentials only in the ignored `.env` file. Manual concern selection remains available if Gemini fails.
- MongoDB stores submitted requests, consent and assignment status. Production still requires authenticated student ownership and staff authorization.
- Student access uses a browser-scoped demo session. Staff demo access requires a server-configured department password. Use fictional records only.
