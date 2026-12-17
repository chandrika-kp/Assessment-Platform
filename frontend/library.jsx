import React, { useState } from "react";
import { useResource, Notice, Pager } from "./common.jsx";
import { answerType, canSkip } from "../public/shared/answers.js";
function Preview({ id, onClose, onChoose }) {
  const {
    data: d,
    error,
    loading,
  } = useResource(`catalogue/${encodeURIComponent(id)}`);
  return (
    <section className="panel" id="library-detail">
      <button className="button outline" onClick={onClose}>
        Close preview
      </button>
      <Notice>{error}</Notice>
      {loading ? (
        <p>Loading questionnaire…</p>
      ) : (
        d && (
          <>
            <h2>{d.title}</h2>
            <p>{d.instructions}</p>
            <p>{d.referencePeriod}</p>
            <Notice>{!d.runnable && d.availabilityReason}</Notice>
            <p>Question preview only. No answers are recorded.</p>
            <ol>
              {d.questions.map((q) => (
                <li key={q.id}>
                  <p>{q.context_text}</p>
                  <strong>{q.text}</strong>
                  <p>
                    {answerType(q)}{" "}
                    {canSkip(q) && "· May be skipped if not applicable"}{" "}
                    {q.display_if && "· Conditional question"}
                  </p>
                  <ul>
                    {q.options.map((o, i) => (
                      <li key={i}>{o.label}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            <button
              className="button primary"
              disabled={!d.runnable}
              onClick={() => onChoose(d.id)}
            >
              Select this assessment for patient
            </button>
          </>
        )
      )}
    </section>
  );
}
export function Library({ catalogue, onChoose }) {
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(0),
    [preview, setPreview] = useState("");
  const filtered = catalogue.filter(
    (a) =>
      (!category || a.category === category) &&
      (filter === "all" ||
        (filter === "available" ? a.runnable : !a.runnable)) &&
      `${a.title} ${a.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <section>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PATIENT ASSESSMENTS &amp; TESTS</p>
          <h1>Assessment Library</h1>
          <p>
            Browse imported assessment definitions and review their question
            structure.
          </p>
        </div>
      </div>
      <p className="library-notice">
        Browse the same questionnaire definitions used for patient sessions.
        Preview questions and answer choices, then select an assessment for a
        patient. Categories help browsing; they do not establish suitability.
      </p>
      <div className="library-toolbar">
        <label className="search-label">
          Search assessments
          <input
            id="library-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="search-label">
          Category
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All categories</option>
            {[...new Set(catalogue.map((a) => a.category))].sort().map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="search-label">
          Availability
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">All</option>
            <option value="available">Available</option>
            <option value="review">Needs review</option>
          </select>
        </label>
      </div>
      <p>
        {filtered.length} of {catalogue.length} assessments
      </p>
      {preview && (
        <Preview
          key={preview}
          id={preview}
          onClose={() => setPreview("")}
          onChoose={onChoose}
        />
      )}
      <div className="library-list">
        {filtered.slice(page * 12, page * 12 + 12).map((a) => (
          <article key={a.id} className="panel catalogue-card">
            <span className="tag">{a.category}</span>
            <h3>{a.title}</h3>
            <p>{a.description}</p>
            <p>
              {a.questionCount} questions ·{" "}
              {a.runnable ? "Available" : "Needs review"}
            </p>
            <div className="report-actions">
              <button
                className="button outline"
                onClick={() => setPreview(a.id)}
              >
                Preview questions
              </button>
              <button
                className="button primary"
                disabled={!a.runnable}
                onClick={() => onChoose(a.id)}
              >
                Select for patient
              </button>
            </div>
          </article>
        ))}
      </div>
      <Pager page={page} setPage={setPage} total={filtered.length} size={12} />
    </section>
  );
}
