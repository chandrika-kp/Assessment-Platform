import React, { useState } from "react";
import {
  useResource,
  Notice,
  ReportLinks,
  PatientSelect,
  date,
} from "./common.jsx";
function Trend({ metric, results, index }) {
  const values = results.map((r) => r.values[index]);
  if (!values.some(Number.isFinite) || !(metric.max > metric.min)) return null;
  const x = (i) => 50 + (i * 600) / Math.max(1, values.length - 1),
    y = (v) => 150 - ((v - metric.min) * 120) / (metric.max - metric.min);
  return (
    <section className="pa-chart">
      <h3>{metric.name}</h3>
      <svg
        className="react-trend"
        role="img"
        aria-label={`${metric.name} recorded values`}
        viewBox="0 0 700 200"
      >
        <text x="5" y="30">
          {metric.max}
        </text>
        <text x="5" y="150">
          {metric.min}
        </text>
        {values.map(
          (v, i) =>
            Number.isFinite(v) && (
              <g key={results[i].id}>
                {i > 0 && Number.isFinite(values[i - 1]) && (
                  <line
                    x1={x(i - 1)}
                    y1={y(values[i - 1])}
                    x2={x(i)}
                    y2={y(v)}
                    stroke="#2767aa"
                    strokeWidth="2"
                  />
                )}
                <circle cx={x(i)} cy={y(v)} r="5" fill="#2767aa">
                  <title>
                    {date(results[i].completedAt)}: {v}
                  </title>
                </circle>
              </g>
            ),
        )}
      </svg>
    </section>
  );
}
function Visits({ groups, initialSession }) {
  const [selected, setSelected] = useState(initialSession || ""),
    [groupKey, setGroupKey] = useState(
      groups.find((g) => g.results.some((r) => r.id === initialSession))?.key ||
        groups[0]?.key ||
        "",
    ),
    [period, setPeriod] = useState("all");
  const group = groups.find((g) => g.key === groupKey) || groups[0];
  if (!group) return <p>No completed assessments for this patient.</p>;
  const cutoff = period === "all" ? 0 : Date.now() - Number(period) * 86400000;
  const visits = group.results.filter(
    (r) => Date.parse(r.completedAt) >= cutoff,
  );
  const current = visits.find((r) => r.id === selected) || visits.at(-1);
  return (
    <>
      <div className="pa-toolbar">
        <label>
          Assessment
          <select
            value={group.key}
            onChange={(e) => {
              setGroupKey(e.target.value);
              setSelected("");
            }}
          >
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.title} · {g.language} · {g.version}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">All visits</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last year</option>
          </select>
        </label>
      </div>
      {group.draftScores && (
        <p className="notice">
          Draft score — not clinically validated. Numeric change does not
          establish clinical improvement.
        </p>
      )}
      <dl className="pa-scores" data-part="scores">
        {group.metrics.map((m, i) => (
          <div key={i} className="pa-score">
            <dt>{m.name}</dt>
            <dd>
              <strong>
                {visits.at(-1)?.values[i] ?? "Unavailable"} / {m.max}
              </strong>
            </dd>
          </div>
        ))}
      </dl>
      {group.metrics.map((m, i) => (
        <Trend key={i} metric={m} results={visits} index={i} />
      ))}
      <h2>Assessment history</h2>
      <div className="pa-table-scroll">
        <table>
          <thead>
            <tr>
              <th>Completed</th>
              <th>Mode</th>
              {group.metrics.map((m, i) => (
                <th key={i}>{m.name}</th>
              ))}
              <th>Responses</th>
              <th>Report</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((r) => (
              <tr key={r.id}>
                <td>
                  <button
                    className="button outline"
                    onClick={() => setSelected(r.id)}
                  >
                    {date(r.completedAt)}
                  </button>
                </td>
                <td>{r.sessionMode}</td>
                {r.values.map((v, i) => (
                  <td key={i}>{v ?? "Unavailable"}</td>
                ))}
                <td>
                  {r.answeredCount} / {r.questionCount}
                </td>
                <td>
                  <ReportLinks id={r.id} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {current ? (
        <>
          <h2>Selected visit</h2>
          <ReportLinks id={current.id} />
          <iframe
            title="Selected assessment report"
            className="pa-report-preview"
            src={`/api/workspace/sessions/${current.id}/report`}
            sandbox="allow-same-origin allow-modals allow-downloads allow-scripts"
          />
        </>
      ) : (
        <p>No visits in this period.</p>
      )}
    </>
  );
}
function Months({ months }) {
  const maximum = Math.max(1, ...months.map((m) => m.completed));
  return (
    <div className="wa-months">
      {months.map((m) => (
        <div key={m.month} className="wa-month">
          <strong>{m.completed}</strong>
          <div className="wa-month-track">
            <span style={{ height: `${(m.completed / maximum) * 100}%` }} />
          </div>
          <small>
            {new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString(undefined, {
              month: "short",
              year: "2-digit",
              timeZone: "UTC",
            })}
          </small>
        </div>
      ))}
    </div>
  );
}
export function Analytics({ patientId, sessionId, patients, onPatientChange }) {
  const [revision, setRevision] = useState(0);
  const overview = useResource("analytics/overview", revision),
    result = useResource(patientId ? `patients/${patientId}/analytics` : null);
  const t = overview.data?.totals,
    hours = t?.medianCompletionHours;
  const cards = t
    ? [
        ["Prescribed tests", t.prescribed, `${t.notStarted} awaiting start`],
        ["Completed tests", t.completed, `${t.inProgress} in progress`],
        [
          "Completion rate",
          t.completionRate == null ? "—" : `${t.completionRate}%`,
          "Of prescribed tests",
        ],
        [
          "Median completion time",
          hours == null
            ? "—"
            : hours < 1
              ? `${Math.round(hours * 60)} min`
              : hours < 24
                ? `${hours.toFixed(1)} hr`
                : `${(hours / 24).toFixed(1)} days`,
          "From prescription to completed report",
        ],
      ]
    : [];
  return (
    <>
      <div className="wa-heading">
        <p>All patients · all time</p>
        <button
          className="button outline"
          disabled={overview.loading}
          onClick={() => setRevision((v) => v + 1)}
        >
          Refresh overview
        </button>
      </div>
      <Notice>{overview.error}</Notice>
      {overview.loading && <p role="status">Loading overview…</p>}
      {t && (
        <>
          <dl className="wa-summary">
            {cards.map(([label, value, hint]) => (
              <div key={label} className="panel wa-stat">
                <dt>{label}</dt>
                <dd>
                  <strong>{value}</strong>
                  <small>{hint}</small>
                </dd>
              </div>
            ))}
          </dl>
          <div className="wa-charts">
            <section className="panel">
              <h2>Completed assessments by month</h2>
              <Months months={overview.data.months} />
              <p className="wa-caption">Last six calendar months (UTC).</p>
            </section>
            <section className="panel">
              <h2>By assessment</h2>
              <div className="wa-forms">
                {overview.data.byForm.map((f) => (
                  <div key={f.title} className="wa-form">
                    <strong>{f.title}</strong>
                    <small>
                      {f.completed} completed · {f.prescribed} prescribed
                    </small>
                    <progress
                      max={f.prescribed}
                      value={f.completed}
                      aria-label={`${f.title}: ${f.completed} of ${f.prescribed} completed`}
                    />
                  </div>
                ))}
                {!overview.data.byForm.length && (
                  <p className="empty-state">
                    Prescribed tests will appear here.
                  </p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
      <section className="panel pa-page">
        <h2>Patient progress</h2>
        <div className="pa-toolbar">
          <PatientSelect
            patients={patients}
            value={patientId}
            id="analytics-patient"
            onChange={onPatientChange}
          />
        </div>
        <Notice>{result.error}</Notice>
        {result.loading ? (
          <p>Loading analytics…</p>
        ) : result.data ? (
          <Visits
            key={patientId}
            groups={result.data.groups}
            initialSession={sessionId}
          />
        ) : (
          <p>Select a patient to see assessment results.</p>
        )}
      </section>
    </>
  );
}
export function Reports({ patientId }) {
  const { data, error, loading } = useResource(
    patientId ? `patients/${patientId}/prescriptions` : null,
  );
  return (
    <div id="report-content">
      <Notice>{error}</Notice>
      {loading ? (
        <p>Loading reports…</p>
      ) : !patientId ? (
        <p>Choose a patient to view reports.</p>
      ) : !data?.length ? (
        <p>No prescribed assessments yet.</p>
      ) : (
        <>
          <h2 className="wa-report-heading">
            {data.filter((r) => r.status === "completed").length} assessment
            reports
          </h2>
          <div className="wa-report-list">
            {data.map((r) => (
              <article className="wa-report-row" key={r.id}>
                <div className="wa-report-detail">
                  <span className={`wa-status wa-status-${r.status}`}>
                    {
                      {
                        completed: "Completed",
                        "in-progress": "In progress",
                        assigned: "Awaiting start",
                      }[r.status]
                    }
                  </span>
                  <h3>{r.title}</h3>
                  {r.metrics?.map((m) => (
                    <p key={m.id}>
                      {m.label}: {m.value} (range {m.min}–{m.max})
                      {m.status === "draft_unvalidated"
                        ? " · Draft score — not clinically validated"
                        : ""}
                    </p>
                  ))}
                  {r.score !== null && (
                    <p>
                      Score: {r.score} / {r.max}
                    </p>
                  )}
                  <p>
                    Prescribed {date(r.createdAt)}
                    {r.completedAt && ` · Completed ${date(r.completedAt)}`}
                  </p>
                </div>
                {r.status === "completed" ? (
                  <ReportLinks id={r.sessionId} />
                ) : (
                  <a
                    className="button primary"
                    href={`/workspace-session.html?prescriptionId=${r.id}`}
                  >
                    {r.status === "assigned"
                      ? "Start assessment"
                      : "Resume assessment"}
                  </a>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
