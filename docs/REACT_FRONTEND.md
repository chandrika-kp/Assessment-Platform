# React frontend

The active workspace and patient assessment screens render with React. Entry point: `frontend/main.jsx`. Workspace components cover patient selection, JSON import, manual records, history, prescribing, library, reports and analytics. The session component uses `use-session.js` for the existing REST/WebSocket protocol; shared answer validation, translations, speech and PCM audio utilities remain unchanged.

Run `npm run dev` to watch React source and the Node server together. `npm start` builds the frontend before starting the server. `npm run build` writes ignored bundles to `public/react/`; builds require the pinned esbuild dev dependency. Install development dependencies in the build stage when deploying. No CDN is needed. Existing page URLs remain valid.

The backend remains responsible for answer validation, revision conflicts, persistence and JSON-based draft score calculations. Reports/PDF continue using the same saved results. The React frontend does not calculate clinical results. Old vanilla modules remain for compatibility and existing tests, but are no longer loaded by the active HTML pages. Legacy retired assessment URLs retain their existing behavior.

Browser regression tests use synthetic patients, isolated SQLite storage and a deterministic WebSocket test double for preference changes. They do not write to the application database. Actual microphone recognition and live Gemini quality depend on provider/browser configuration.

The React components retain the layout, icon paths and shared styles from commit `fd2a5c1`, including the prescription stepper, searchable assessment picker, session answer cards and analytics overview. `frontend/style.css` only supplies supplementary React-specific styles.
