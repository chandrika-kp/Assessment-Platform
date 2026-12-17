import React, { useState } from "react";
import {
  answerType,
  answerError,
  numericSchema,
  canSkip,
  isSkipped,
} from "../public/shared/answers.js";
import { Notice } from "./common.jsx";
export function Answer({ q, value = null, disabled, labels, onSave }) {
  const type = answerType(q),
    multiple = type === "multiple_choice";
  const [draft, setDraft] = useState(value ?? (multiple ? [] : "")),
    [error, setError] = useState("");
  function submit(v) {
    const problem = answerError(q, v);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    onSave(v);
  }
  const schema = numericSchema(q);
  return (
    <form
      className="typed-answer workspace-options"
      onSubmit={(e) => {
        e.preventDefault();
        submit(
          ["integer", "number"].includes(type)
            ? draft === ""
              ? null
              : Number(draft)
            : draft,
        );
      }}
    >
      <fieldset disabled={disabled}>
        <legend>{labels.response}</legend>
        {type.endsWith("choice") ? (
          q.options.map((o, i) => (
            <label className="workspace-option" key={i}>
              <input
                type={multiple ? "checkbox" : "radio"}
                name={`answer-${q.id}`}
                checked={
                  multiple
                    ? Array.isArray(draft) && draft.includes(o.value)
                    : value === o.value
                }
                onChange={(e) => {
                  if (!multiple) {
                    submit(o.value);
                    return;
                  }
                  const exclusive = q.input_spec?.exclusive_option_ids || [];
                  setDraft((prev) =>
                    e.target.checked
                      ? exclusive.includes(o.id)
                        ? [o.value]
                        : [
                            ...(Array.isArray(prev) ? prev : []).filter(
                              (v) =>
                                !q.options.some(
                                  (x) =>
                                    x.value === v && exclusive.includes(x.id),
                                ),
                            ),
                            o.value,
                          ]
                      : (Array.isArray(prev) ? prev : []).filter(
                          (v) => v !== o.value,
                        ),
                  );
                }}
              />
              <span>{o.label}</span>
            </label>
          ))
        ) : type === "text" ? (
          <textarea
            aria-label={q.text}
            required
            maxLength={q.input_spec?.answer_schema?.maxLength}
            minLength={q.input_spec?.answer_schema?.minLength}
            value={isSkipped(draft) ? "" : draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        ) : (
          <>
            <input
              aria-label={q.text}
              type="number"
              required
              min={schema.minimum}
              max={schema.maximum}
              step={type === "integer" ? 1 : schema.multipleOf || "any"}
              value={isSkipped(draft) ? "" : draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <p>
              {schema.minimum != null && `Minimum ${schema.minimum}`}{" "}
              {schema.maximum != null && ` · Maximum ${schema.maximum}`}{" "}
              {q.input_spec?.unit}
            </p>
          </>
        )}
        {type !== "single_choice" && (
          <button className="button primary">{labels.saveResponse}</button>
        )}
        {canSkip(q) && (
          <button
            type="button"
            className="button outline"
            onClick={() => submit({ skipped: true, reason: "not_applicable" })}
          >
            {labels.skip}
          </button>
        )}
      </fieldset>
      <Notice>{error}</Notice>
    </form>
  );
}
