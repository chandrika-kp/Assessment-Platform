import React, { useEffect, useRef, useState } from "react";
export { api, date } from "../public/shared/api.js";
import { api } from "../public/shared/api.js";
export function useResource(path, revision = 0) {
  const [result, setResult] = useState({
    data: null,
    error: "",
    loading: true,
  });
  useEffect(() => {
    const controller = new AbortController();
    setResult({ data: null, error: "", loading: true });
    if (!path) {
      setResult({ data: null, error: "", loading: false });
      return;
    }
    api(path, { signal: controller.signal })
      .then((data) => setResult({ data, error: "", loading: false }))
      .catch((e) => {
        if (!controller.signal.aborted)
          setResult({ data: null, error: e.message, loading: false });
      });
    return () => controller.abort();
  }, [path, revision]);
  return result;
}
export function Notice({ children }) {
  return children ? (
    <p className="notice alert" role="alert">
      {children}
    </p>
  ) : null;
}
export function ReportLinks({ id }) {
  return (
    <div className="report-actions">
      <a
        className="button outline"
        target="_blank"
        rel="noopener"
        href={`/api/workspace/sessions/${encodeURIComponent(id)}/report`}
      >
        View / print report
      </a>
      <a
        className="button outline"
        href={`/api/workspace/sessions/${encodeURIComponent(id)}/report?format=pdf`}
      >
        Download PDF
      </a>
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={onClose} aria-label={title}>
      <header className="react-row">
        <h2>{title}</h2>
        <button type="button" className="button outline" onClick={onClose}>
          Close
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function PatientSelect({ patients, value, onChange, id }) {
  return (
    <label>
      Patient
      <select
        className="patient-picker"
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose a patient</option>
        {patients.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Pager({ page, setPage, total, size }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="patient-pagination">
      <button
        className="button outline"
        disabled={page === 0}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </button>
      <span>{total ? `Page ${page + 1} of ${pages}` : "No results"}</span>
      <button
        className="button outline"
        disabled={page + 1 >= pages}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </div>
  );
}
export function Scores({ metrics = [] }) {
  return (
    <>
      {metrics.map((m) => (
        <p key={m.id}>
          <strong>
            {m.label}:{" "}
            {m.value == null
              ? "Unavailable"
              : `${m.value} (range ${m.min}–${m.max})`}
          </strong>
          {m.reason && <small className="react-block">{m.reason}</small>}
        </p>
      ))}
    </>
  );
}
