# Assessment Platform repository guide

This repository is the personal copy of the Assessment Platform prototype:

`https://github.com/chandrika-kp/Assessment-Platform`

It is a standalone demonstration for clinician-selected assessments, patient
completion, reports, optional Gemini conversations, and patient-level
analytics. It is not connected to the Casebook backend. Patient data in the
prototype is synthetic and must not be treated as production clinical data.

## Branch workflow

- `main` is the personal baseline/release branch.
- `dev` is the shared development branch and is the source for `main` in this
  repository copy.
- `chandrika` is the frontend and patient-record feature branch.
- `test` is the database workflow and report-configuration feature branch.

Recommended flow:

1. Create a feature branch from `dev` or `main`.
2. Make and test the change locally.
3. Commit with a clear message and push the feature branch.
4. Open a pull request into `dev`.
5. Validate the integrated branch, then promote `dev` to `main`.

Do not commit `.env`, `.env.local`, database files, API keys, or real patient
data. Keep pull requests small enough to review and document any database or
assessment-content changes.

## Repository layout

```text
frontend/   React application, Vite build, browser tests, and proxy config
backend/    Node.js HTTP/WebSocket server, scoring, persistence, and scripts
backend/data/   Assessment import files and synthetic patient fixtures
backend/docs/   Architecture, API, deployment, and audit documentation
```

The frontend and backend have separate `package.json` files and dependency
installations. There is no root application package to run.

## Technology stack

- Runtime: Node.js 24 or newer.
- Frontend: React 19, React DOM, Vite 7, JSX, and CSS.
- Backend: Node.js ES modules, native HTTP APIs, WebSockets, and `ws`.
- AI integration: Google Gemini through `@google/genai`.
- Databases: SQLite for local development; PostgreSQL for hosted use through
  `pg`.
- Hosting: Vercel configuration is provided separately for the frontend and
  backend.
- Testing: Node's built-in test runner, backend checks, frontend tests, and
  Vite production builds.

## Local setup

Use two terminals from a fresh clone:

```bash
cd backend
npm ci
cp .env.example .env
npm run db:import-content
npm start
```

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. The backend listens on
`http://127.0.0.1:4174` by default. The frontend proxies API and WebSocket
traffic to the backend.

## Environment configuration

Backend variables belong in `backend/.env` or `backend/.env.local`:

| Variable | Purpose | Default/example |
| --- | --- | --- |
| `GEMINI_API_KEY` | Enables Gemini voice and conversation features | unset |
| `GEMINI_LIVE_MODEL` | Gemini Live voice model | `gemini-3.8-live` |
| `GEMINI_TEXT_MODEL` | Gemini text conversation model | `gemini-3.5-flash-lite` |
| `PORT` | Backend port | `4174` |
| `HOST` | Backend bind address | `127.0.0.1` |
| `DATABASE_URL` | PostgreSQL connection string | unset; SQLite is used |
| `DB_PATH` | SQLite runtime database path | backend default |
| `CONTENT_DB_PATH` | SQLite assessment-content database path | backend default |
| `FRONTEND_ORIGINS` | Comma-separated allowed frontend origins | local port 5173 origins |

Frontend variables belong in `frontend/.env.local`:

| Variable | Purpose | Default/example |
| --- | --- | --- |
| `BACKEND_URL` | Vite development/preview proxy target | `http://127.0.0.1:4174` |
| `VITE_API_BASE_URL` | Public API origin for separate hosting | blank for same-origin |

Never put database URLs, Gemini keys, or other secrets in frontend variables.
Only `*.env.example` files are intended for version control.

## Verification commands

Run commands inside the relevant application directory:

```bash
cd backend
npm run check
npm test

cd ../frontend
npm run build
npm test
```

For a new database, run `npm run db:import-content` once before starting the
backend. The import loads the assessment catalogue and synthetic patient
fixtures. Restart the backend after publishing new content.

## Data and clinical-safety notes

- The assessment catalogue is imported into the database; runtime sessions
  use snapshots so later catalogue changes do not alter an active form.
- Local SQLite files are ignored by Git.
- The prototype has no production authentication, Casebook patient API,
  patient notification, or automatic clinical escalation integration.
- Imported scoring is draft workflow support and is not clinical validation.
- Use only synthetic or de-identified information in development and testing.

## Related documentation

- [Backend guide](backend/README.md)
- [Frontend guide](frontend/README.md)
- [API reference](backend/docs/API.md)
- [Architecture](backend/docs/PROTOTYPE_ARCHITECTURE.md)
- [Vercel deployment](backend/docs/VERCEL_DEPLOYMENT.md)
