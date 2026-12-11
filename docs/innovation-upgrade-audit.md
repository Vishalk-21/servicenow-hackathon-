# CareBridge innovation upgrade audit

## Baseline

React, Vite, TypeScript, Zustand and React Router drive Home, Support, Recommendations, Review, Confirmation, Requests, Request Detail, Services, Privacy, Resources, Login and Staff. Shared components provide navigation, cards and notices. The recommendation map is a static concern-to-service view. Chat uses Gemini structured replies with API and browser fallbacks.

FastAPI exposes health, readiness, chat sessions and messages, directory and availability, routing, request creation and retrieval, timelines, follow-up and department-scoped staff assignment updates. MongoDB stores request, assignments and events in one document. No PostgreSQL migration history or Supabase authorization is present. Browser ownership and staff department passwords are demo authorization. Environment credentials remain in the ignored configuration. The example file is credential-free.

| Area | Baseline | Upgrade |
|---|---|---|
| Chat and concern confirmation | Working with deterministic fallback, live provider dependent | Extract and explicitly confirm a student-stated deadline |
| Routing and graph | Partial | Coverage-aware plans, verified prerequisites, interactive details |
| Alternatives and waiting | Partial | Strategy comparison and matched interim resources |
| Consent | Partial | Department payload fingerprints, selective deadline sharing, fresh alternative consent |
| Recovery | Partial | Persistent response target and idempotent recovery events |
| Deployment | Local configuration available | Document configuration and safely verify using isolated test data |

Existing request documents remain readable. Added workflow fields are additive. The brief references PostgreSQL while the running repository uses MongoDB at the user's earlier request. Do not reset either datastore or copy existing data pending a migration decision.

## Verification

Unit-test the plan builder and dependency validator, then run MongoDB integration tests for owner isolation, consent and repeated deadline checks. Exercise the full web workflow in Playwright with the deterministic chat fixture. Treat external Gemini availability separately from deterministic tests.
