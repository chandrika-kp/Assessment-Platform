import React, { useState } from "react";
import { api, date, useResource, Notice, Modal } from "./common.jsx";
export function PatientEditor({ patients, patient, kind, onClose, onSaved }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState(null),
    [preview, setPreview] = useState(null),
    [prepared, setPrepared] = useState(null),
    [target, setTarget] = useState("");
  const targetRecord = useResource(
    target ? `patients/${encodeURIComponent(target)}` : null,
  );
  async function prepare() {
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      if (!file) throw Error("Choose a JSON report first.");
      if (file.size > 2 * 1024 * 1024)
        throw Error("Choose a report up to 2 MB.");
      const input = {
        document: JSON.parse(await file.text()),
        fileName: file.name,
      };
      const next = await api("patient-imports/preview", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setPrepared(input);
      setPreview(next);
      setTarget(next.matchingPatients[0]?.id || "");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      let saved;
      if (kind === "import") {
        const current = targetRecord.data;
        if (target && (!current || current.id !== target))
          throw Error("Wait for patient details to load before saving.");
        const result = await api("patient-imports", {
          method: "POST",
          body: JSON.stringify({
            ...prepared,
            patientId: target || null,
            expectedVersion: current?.recordVersion,
          }),
        });
        saved = result.patient;
      } else if (kind === "note")
        saved = await api(`patients/${patient.id}/records`, {
          method: "POST",
          body: JSON.stringify({
            summary: fields.summary,
            expectedVersion: patient.recordVersion,
          }),
        });
      else
        saved = await api("patients", {
          method: "POST",
          body: JSON.stringify(fields),
        });
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e.message);
      if (kind === "import") setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        kind === "import"
          ? "Import patient JSON"
          : kind === "note"
            ? "Add clinical history"
            : "Add patient"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <Notice>{error}</Notice>
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          {kind === "import" ? (
            <>
              <label>
                JSON report
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    setFile(e.target.files[0]);
                    setPreview(null);
                  }}
                />
              </label>
              <button
                type="button"
                className="button outline"
                onClick={prepare}
              >
                Preview import
              </button>
              {preview && (
                <>
                  <h3>{preview.profile.name}</h3>
                  <p>
                    Patient ID: {preview.profile.externalId} ·{" "}
                    {preview.profile.recordedAge} · {preview.profile.gender}
                  </p>
                  <p>
                    All {preview.sections.length} report sections will be
                    preserved.
                  </p>
                  <details>
                    <summary>History summary</summary>
                    <pre className="source-record">
                      {preview.profile.historySummary}
                    </pre>
                  </details>
                  <label>
                    Save to
                    <select
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option
                        value=""
                        disabled={preview.matchingPatients.length > 0}
                      >
                        Create a new patient
                      </option>
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.externalId || p.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <Notice>{targetRecord.error}</Notice>
                  <p>
                    Import adds a new record version. Earlier records are
                    preserved.
                  </p>
                </>
              )}
            </>
          ) : kind === "note" ? (
            <>
              <p>{patient.name}</p>
              <label>
                Clinical history
                <textarea name="summary" required maxLength={24000} rows={8} />
              </label>
            </>
          ) : (
            <>
              <label>
                Name
                <input name="name" required maxLength={150} />
              </label>
              <label>
                Age
                <input name="age" type="number" min="0" max="130" />
              </label>
              <label>
                Gender
                <select name="gender">
                  <option value="">Not recorded</option>
                  {["Male", "Female", "Other", "Prefer not to say"].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
              <label>
                Email
                <input name="email" type="email" />
              </label>
              <label>
                History summary
                <textarea
                  name="historySummary"
                  required
                  maxLength={24000}
                  rows={6}
                />
              </label>
            </>
          )}
          <button
            className="button primary"
            disabled={
              busy ||
              (kind === "import" &&
                (!preview ||
                  (target && (targetRecord.loading || !targetRecord.data))))
            }
          >
            {busy ? "Saving…" : "Save patient record"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
function Record({ patientId, record }) {
  const [full, setFull] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try {
      setFull(await api(`patients/${patientId}/records/${record.id}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(full.document, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `patient-report-v${record.version}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <details>
      <summary>
        Version {record.version} · {record.type} · {date(record.createdAt)}
      </summary>
      <p>Recorded locally · author not verified</p>
      <pre className="source-record">{record.summary}</pre>
      <details>
        <summary>Patient details at this version</summary>
        <pre className="source-record">
          {JSON.stringify(record.profile, null, 2)}
        </pre>
      </details>
      <Notice>{error}</Notice>
      {record.hasDocument &&
        (full ? (
          <>
            <button className="button outline" onClick={download}>
              Download saved JSON
            </button>
            <pre className="source-record">
              {JSON.stringify(full.document, null, 2)}
            </pre>
          </>
        ) : (
          <button className="button outline" disabled={busy} onClick={load}>
            View complete saved JSON
          </button>
        ))}
    </details>
  );
}
export function Records({ patient, onClose }) {
  const { data, error, loading } = useResource(
    `patients/${patient.id}/records`,
  );
  return (
    <Modal title={`${patient.name} — Record history`} onClose={onClose}>
      <Notice>{error}</Notice>
      {loading ? (
        <p>Loading records…</p>
      ) : (
        data?.map((r) => (
          <Record key={r.id} patientId={patient.id} record={r} />
        ))
      )}
    </Modal>
  );
}
