import React, { useEffect, useRef, useState } from "react";
import {
  api,
  date,
  useResource,
  Notice,
  PatientSelect,
  Pager,
} from "./common.jsx";
import { PatientEditor, Records } from "./records.jsx";
import { Icon } from "./icons.jsx";
import { Library } from "./library.jsx";
import { Analytics, Reports } from "./analytics.jsx";
function Consult({
  patientId,
  catalogue,
  configured,
  selected,
  setSelected,
  onChangePatient,
  onEdit,
  onHistory,
  navigate,
  revision,
}) {
  const {
      data: p,
      error,
      loading,
    } = useResource(`patients/${patientId}`, revision),
    recent = useResource(`patients/${patientId}/sessions`, revision);
  const [suggestions, setSuggestions] = useState(null),
    [messages, setMessages] = useState([]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState(""),
    [rx, setRx] = useState(null),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("");
  const generation = useRef(0),
    manual = useRef(Boolean(selected));
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function suggest(source = "history", refresh = false) {
    const token = ++generation.current;
    setBusy(true);
    setFailure("");
    const next =
      source === "doctor"
        ? [...messages.slice(-28), { role: "user", text }]
        : [];
    try {
      const result = await api(`patients/${patientId}/recommendations`, {
        method: "POST",
        body: JSON.stringify({ source, refresh, messages: next }),
      });
      if (token !== generation.current) return;
      setSuggestions(result);
      if (source === "doctor") {
        setMessages([...next, { role: "assistant", text: result.reply }]);
        setText("");
      }
      if (
        !manual.current &&
        catalogue.find((a) => a.id === result.primaryAssessmentId)?.runnable
      )
        setSelected(result.primaryAssessmentId);
    } catch (e) {
      if (token === generation.current) setFailure(e.message);
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (configured) suggest();
  }, [patientId]);
  function choose(id) {
    manual.current = true;
    setSelected(id);
    setRx(null);
  }
  async function prescribe() {
    setBusy(true);
    setFailure("");
    try {
      setRx(
        await api(`patients/${patientId}/prescriptions`, {
          method: "POST",
          body: JSON.stringify({ assessmentId: selected }),
        }),
      );
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(false);
    }
  }
  const assessment = catalogue.find((a) => a.id === selected),
    lines = p?.historySummary?.split(/\n+/).filter(Boolean) || [];
  return (
    <div className="workspace-grid prescription-layout">
      <aside className="workspace-side" aria-label="Patient context">
        <section className="panel patient-context-panel">
          <div className="panel-heading">
            <h2>Patient overview</h2>
            <button
              className="button outline change-patient"
              onClick={onChangePatient}
            >
              Change patient
            </button>
          </div>
          <Notice>{error}</Notice>
          {loading ? (
            <p>Loading patient…</p>
          ) : (
            p && (
              <>
                <div className="patient-identity">
                  <span className="patient-avatar" aria-hidden="true">
                    {p.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div>
                    <h2>{p.name}</h2>
                    <p className="muted-text">
                      {p.recordedAge == null
                        ? "Age not recorded"
                        : `${p.recordedAge} years`}{" "}
                      · {p.gender || "Gender not recorded"}
                    </p>
                  </div>
                </div>
                <details open className="patient-history">
                  <summary>Patient history</summary>
                  <ul className="summary-list">
                    {lines.slice(0, 2).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                  {lines.length > 2 && (
                    <details>
                      <summary>
                        Show {lines.length - 2} more history entries
                      </summary>
                      <ul className="summary-list">
                        {lines.slice(2).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </details>
                {p.sourceProfile && (
                  <details>
                    <summary>Complete imported record</summary>
                    <pre className="source-record">
                      {JSON.stringify(p.sourceProfile, null, 2)}
                    </pre>
                  </details>
                )}
                <div>
                  <button className="button outline" onClick={() => onEdit(p)}>
                    Add clinical history
                  </button>
                  <button
                    className="button outline"
                    onClick={() => onHistory(p)}
                  >
                    Record history
                  </button>
                </div>
                <div className="patient-context-actions">
                  <button
                    className="button outline"
                    onClick={() => navigate("reports", p.id)}
                  >
                    Reports
                  </button>
                  <button
                    className="button outline"
                    onClick={() => navigate("analytics", p.id)}
                  >
                    Analytics
                  </button>
                </div>
              </>
            )
          )}
        </section>
        <section className="panel recent-assessments-panel">
          <h2>Recent assessments</h2>
          <Notice>{recent.error}</Notice>
          {recent.data?.length === 0 && (
            <p>No saved sessions for this patient yet.</p>
          )}
          {recent.data?.slice(0, 5).map((s) => (
            <p key={s.id} className="recent-session">
              <a
                href={
                  s.status === "completed"
                    ? `/api/workspace/sessions/${s.id}/report`
                    : `/workspace-session.html?prescriptionId=${s.prescriptionId}`
                }
              >
                {s.definition.title}
              </a>
              <small className="react-block">
                {s.status} · {date(s.completedAt || s.startedAt)}
              </small>
            </p>
          ))}
        </section>
      </aside>
      <div className="workspace-main">
        <Notice>{failure}</Notice>
        <section className="panel suggested-assessments-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <span className="flow-number" aria-hidden="true">
                  1
                </span>
                Suggested assessments
              </h2>
              <p className="panel-description">
                Review the options suggested from the patient’s history.
              </p>
            </div>
            <button
              className="button outline"
              disabled={!configured || busy}
              onClick={() => suggest("history", true)}
            >
              Refresh
            </button>
          </div>
          {busy && (
            <p className="loading-state" role="status">
              Preparing suggestions…
            </p>
          )}
          {!configured && (
            <p>Suggestions are unavailable. Choose an assessment below.</p>
          )}
          <p>{suggestions?.reply}</p>
          {suggestions?.suggestions.map((s) => {
            const a = catalogue.find((a) => a.id === s.assessmentId);
            return (
              a && (
                <article className="suggestion-card" key={a.id}>
                  <h3>{a.title}</h3>
                  <details>
                    <summary>Details</summary>
                    <p>{s.reason}</p>
                    <p>{s.caution}</p>
                  </details>
                  <button
                    className="button outline"
                    disabled={!a.runnable}
                    onClick={() => choose(a.id)}
                  >
                    Select {a.shortTitle || a.title}
                  </button>
                </article>
              )
            );
          })}
        </section>
        <section className="panel doctor-conversation-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <span className="flow-number" aria-hidden="true">
                  2
                </span>
                Discuss symptoms
              </h2>
              <p className="panel-description">
                Share patient-reported symptoms or doctor observations to
                explore suitable assessments.
              </p>
            </div>
            <span className="tag">AI-assisted</span>
          </div>
          <div className="chat-log">
            {messages.map((m, i) => (
              <p key={i} className={`chat-message ${m.role}`}>
                <strong>
                  {m.role === "user" ? "You" : "Assessment assistant"}:{" "}
                </strong>
                {m.text}
              </p>
            ))}
          </div>
          <form
            className="symptom-composer"
            onSubmit={(e) => {
              e.preventDefault();
              suggest("doctor");
            }}
          >
            <label>
              Symptoms or observations
              <textarea
                id="doctor-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={!configured || busy}
                maxLength={4000}
                rows={3}
                placeholder="Describe the symptoms, when they started, and how they affect daily life…"
              />
            </label>
            <div className="symptom-composer-actions">
              <p>Include duration, frequency, and impact on daily life.</p>
              <button
                className="button primary"
                disabled={!configured || busy || !text.trim()}
              >
                Suggest assessments
              </button>
            </div>
          </form>
          <p className="discussion-note">
            AI-assisted suggestions support clinician review. This conversation
            is not saved to the patient record.
          </p>
        </section>
        <section className="panel decision-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <span className="flow-number" aria-hidden="true">
                  3
                </span>
                Select &amp; prescribe
              </h2>
              <p className="panel-description">
                Choose a suggested assessment or search the full catalogue.
              </p>
            </div>
          </div>
          <details id="assessment-dropdown" className="assessment-dropdown">
            <summary aria-label="Choose an assessment">
              <span>{assessment?.title || "Choose an assessment…"}</span>
              <span aria-hidden="true">⌄</span>
            </summary>
            <div className="assessment-dropdown-menu">
              <div className="assessment-filters">
                <label>
                  Search assessments
                  <input
                    id="assessment-search"
                    type="search"
                    value={search}
                    placeholder="Name or purpose"
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label>
                  Category
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {[...new Set(catalogue.map((a) => a.category))]
                      .sort()
                      .map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                  </select>
                </label>
              </div>
              <div className="assessment-list-heading">
                <span>Assessments</span>
                {(search || category) && (
                  <button
                    className="button outline"
                    onClick={() => {
                      setSearch("");
                      setCategory("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
              <div
                id="assessment-list"
                className="assessment-list"
                role="radiogroup"
                aria-label="Assessments"
              >
                {catalogue
                  .filter(
                    (a) =>
                      (!category || a.category === category) &&
                      `${a.title} ${a.description}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                  )
                  .map((a) => (
                    <label
                      className={`assessment-row ${selected === a.id ? "selected" : ""}`}
                      key={a.id}
                    >
                      <input
                        type="radio"
                        name="assessment"
                        checked={selected === a.id}
                        disabled={!a.runnable}
                        onChange={() => choose(a.id)}
                        onClick={(e) => {
                          e.target.closest("details").open = false;
                        }}
                      />
                      <span>
                        <strong>{a.title}</strong>
                        <small>
                          {a.questionCount} questions · {a.category}
                          {!a.runnable && " · Unavailable"}
                        </small>
                      </span>
                    </label>
                  ))}
              </div>
            </div>
          </details>
          <div className="assessment-selection-footer">
            {assessment && (
              <div id="selection-details">
                <h3>{assessment.title}</h3>
                <p className="tag">
                  {assessment.questionCount} questions ·{" "}
                  {assessment.draftScoringAvailable
                    ? "Draft scores available · not clinically validated"
                    : "Responses only"}
                </p>
                <details>
                  <summary>Assessment details</summary>
                  <p>{assessment.description}</p>
                </details>
              </div>
            )}
            <div className="prescription-actions">
              <button
                id="prescribe-button"
                className="button primary"
                disabled={!assessment?.runnable || busy}
                onClick={prescribe}
              >
                Confirm &amp; Prescribe
              </button>
            </div>
          </div>
          {rx && (
            <p className="notice">
              Assessment prescribed.{" "}
              <a
                className="button primary"
                href={`/workspace-session.html?prescriptionId=${rx.id}`}
              >
                Start assessment →
              </a>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
export default function Workspace() {
  const initial = new URLSearchParams(location.search);
  const [view, setView] = useState(initial.get("view") || "prescribe"),
    [patientId, setPatientId] = useState(initial.get("patient") || ""),
    [confirm, setConfirm] = useState(false),
    [collapsed, setCollapsed] = useState(false),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState(""),
    [editor, setEditor] = useState(null),
    [historyPatient, setHistoryPatient] = useState(null),
    [revision, setRevision] = useState(0);
  const people = useResource("patients", revision),
    config = useResource("catalogue"),
    patients = people.data || [],
    catalogue = config.data?.catalogue || [];
  function navigate(next, id = patientId) {
    setView(next);
    setPatientId(id);
    const url = new URL(location.href);
    url.searchParams.set("view", next);
    id
      ? url.searchParams.set("patient", id)
      : url.searchParams.delete("patient");
    url.searchParams.delete("session");
    history.pushState({}, "", url);
  }
  useEffect(() => {
    const change = () => {
      const p = new URLSearchParams(location.search);
      setView(p.get("view") || "prescribe");
      setPatientId(p.get("patient") || "");
      setConfirm(false);
    };
    addEventListener("popstate", change);
    return () => removeEventListener("popstate", change);
  }, []);
  function saved(p) {
    setRevision((v) => v + 1);
    setPatientId(p.id);
    setConfirm(true);
    setCollapsed(true);
    navigate("prescribe", p.id);
  }
  const matches = patients.filter((p) =>
    `${p.name} ${p.externalId || p.id}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const labels = {
    prescribe: "Prescribe Test",
    reports: "View Test Reports",
    analytics: "Analytics",
    library: "Assessment Library",
  };
  return (
    <div
      className={`clinic-app react-app ${view === "prescribe" ? `prescribing-active ${!confirm ? "patient-selection-active" : ""}` : ""} ${collapsed ? "sidebar-collapsed" : ""}`}
    >
      <aside className="sidebar" aria-label="Main navigation">
        <button
          id="sidebar-toggle"
          className="logo"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <img className="logo-mark" src="/assets/openmind-mark.svg" alt="" />
          <span className="logo-word">penMind</span>
          <svg className="collapse-icon" aria-hidden="true" viewBox="0 0 24 24">
            <path d="m14 5-7 7 7 7" />
          </svg>
        </button>
        <p className="nav-caption">Clinical workspace</p>
        <nav aria-label="Patient assessment navigation">
          {[
            ["edit", "Deep Research"],
            ["book", "Patient Casebooks"],
            ["sliders", "MindScribe"],
          ].map(([icon, label]) => (
            <div key={icon} className="nav-row muted" title={label}>
              <Icon name={icon} />
              <span className="nav-label">{label}</span>
            </div>
          ))}
          <div className="nav-row subsection">Patient care</div>
          {Object.entries(labels).map(([id, label]) => (
            <button
              id={`nav-${id}`}
              className={`nav-row nav-action ${view === id ? "active" : ""}`}
              key={id}
              aria-label={label}
              aria-current={view === id ? "page" : undefined}
              title={label}
              onClick={() => navigate(id)}
            >
              <Icon
                name={
                  {
                    prescribe: "add",
                    reports: "chart",
                    analytics: "chart",
                    library: "library",
                  }[id]
                }
              />
              <span className="nav-label">{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="workspace-avatar" aria-hidden="true">
            OM
          </span>
          <div className="footer-label">
            <strong>Assessment workspace</strong>
            <small>Patient records</small>
          </div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <span className="app-switcher">
            <span className="workspace-dot" aria-hidden="true" />
            Clinical workspace
          </span>
          <span className="topbar-caption">
            Patient Assessments &amp; Tests <span aria-hidden="true">/</span>{" "}
            Assessments
          </span>
        </header>
        <main className="content">
          <Notice>{people.error || config.error}</Notice>
          {!config.data ? (
            <p>Loading workspace…</p>
          ) : view === "prescribe" ? (
            <section id="prescribe-view">
              <div className="prescription-heading">
                <div className="prescription-title">
                  {confirm && (
                    <button
                      className="button outline workspace-back"
                      onClick={() => setConfirm(false)}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24">
                        <path d="m10 5-7 7 7 7M3 12h18" />
                      </svg>
                      Back
                    </button>
                  )}
                  <h1>Prescribe Test</h1>
                </div>
                <div className="steps" aria-label="Prescription progress">
                  <div className={`step ${confirm ? "done" : "current"}`}>
                    <span>1</span>Select patient
                  </div>
                  <div className="step-line" />
                  <div className={`step ${confirm ? "current" : ""}`}>
                    <span>2</span>Confirm &amp; Prescribe
                  </div>
                </div>
              </div>
              {confirm && patientId ? (
                <Consult
                  key={patientId}
                  patientId={patientId}
                  catalogue={catalogue}
                  configured={config.data.geminiConfigured}
                  selected={selected}
                  setSelected={setSelected}
                  onChangePatient={() => setConfirm(false)}
                  onEdit={(p) => setEditor({ kind: "note", patient: p })}
                  onHistory={setHistoryPatient}
                  navigate={navigate}
                  revision={revision}
                />
              ) : (
                <section className="panel patient-selection">
                  <div className="patient-selection-heading">
                    <h2>Select a patient</h2>
                    <span className="tag" role="status">
                      {matches.length} patients
                    </span>
                  </div>
                  <div className="patient-toolbar">
                    <div className="search-box">
                      <svg
                        className="search-icon"
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                      >
                        <circle cx="10.5" cy="10.5" r="6.5" />
                        <path d="m16 16 4.5 4.5" />
                      </svg>
                      <input
                        aria-label="Search patients"
                        id="patient-search"
                        type="search"
                        placeholder="Search patients…"
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setPage(0);
                        }}
                      />
                    </div>
                    <button
                      className="button outline"
                      onClick={() => setEditor({ kind: "import" })}
                    >
                      Import patient JSON
                    </button>
                    <button
                      className="button primary"
                      onClick={() => setEditor({ kind: "create" })}
                    >
                      ＋ Add patient
                    </button>
                  </div>
                  <div
                    id="patient-list"
                    className="patient-list"
                    role="radiogroup"
                    aria-label="Patients"
                  >
                    {matches.slice(page * 5, page * 5 + 5).map((p) => (
                      <label
                        className={`patient-row ${patientId === p.id ? "selected" : ""}`}
                        key={p.id}
                      >
                        <input
                          type="radio"
                          name="patient"
                          value={p.id}
                          checked={patientId === p.id}
                          onChange={() => setPatientId(p.id)}
                        />
                        <span className="patient-avatar">
                          {p.name
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <span className="patient-name">
                          {p.name}
                          <small className="patient-subtitle">
                            {p.source === "NeuroTwin"
                              ? "Imported NeuroTwin record"
                              : p.source === "Sample"
                                ? "Sample patient"
                                : "Patient history available"}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                  {matches.length > 5 && (
                    <Pager
                      page={page}
                      setPage={setPage}
                      total={matches.length}
                      size={5}
                    />
                  )}
                  <div className="actions">
                    <p className="selection-status" role="status">
                      {patientId
                        ? `${patients.find((p) => p.id === patientId)?.name || "Patient"} selected`
                        : "Select a patient to continue"}
                    </p>
                    <button
                      id="next-step"
                      className="button primary"
                      disabled={!patientId}
                      onClick={() => {
                        setConfirm(true);
                        setCollapsed(true);
                      }}
                    >
                      Continue <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </section>
              )}
            </section>
          ) : view === "library" ? (
            <Library
              catalogue={catalogue}
              onChoose={(id) => {
                setSelected(id);
                navigate("prescribe");
                setConfirm(Boolean(patientId));
                if (patientId) setCollapsed(true);
              }}
            />
          ) : (
            <section>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">PATIENT ASSESSMENTS &amp; TESTS</p>
                  <h1>
                    {view === "analytics"
                      ? "Assessment Analytics"
                      : labels[view] || "Patient assessments"}
                  </h1>
                  <p>
                    {view === "reports"
                      ? "Choose a patient to see assigned assessments and completed reports."
                      : "Track assessment activity and review patient progress. Score trends are shown separately for each assessment."}
                  </p>
                </div>
              </div>
              {view === "reports" && (
                <PatientSelect
                  patients={patients}
                  value={patientId}
                  id={
                    view === "reports" ? "report-patient" : "analytics-patient"
                  }
                  onChange={(id) => navigate(view, id)}
                />
              )}
              {view === "reports" ? (
                <Reports key={patientId} patientId={patientId} />
              ) : (
                <Analytics
                  key={patientId}
                  patientId={patientId}
                  patients={patients}
                  onPatientChange={(id) => navigate(view, id)}
                  sessionId={initial.get("session")}
                />
              )}
            </section>
          )}
        </main>
      </div>
      {editor && (
        <PatientEditor
          {...editor}
          patients={patients}
          onSaved={saved}
          onClose={() => setEditor(null)}
        />
      )}{" "}
      {historyPatient && (
        <Records
          patient={historyPatient}
          onClose={() => setHistoryPatient(null)}
        />
      )}
    </div>
  );
}
