import React, { useEffect, useRef, useState } from "react";
import { useSession } from "./use-session.js";
import { SessionIcon } from "./icons.jsx";
import { Answer } from "./answer.jsx";
import { Notice, Modal, ReportLinks, Scores } from "./common.jsx";
import {
  presentation,
  sessionLabels,
  formatLabel,
} from "../public/shared/presentation.js";
import {
  currentQuestionIndex,
  visibleQuestion,
  responseLabel,
  answerType,
} from "../public/shared/answers.js";
import {
  BrowserSpeech,
  matchSpokenOption,
  speechLocale,
} from "../public/session/media.js";
function Camera({ connected, onFrame, mode, onDisconnect }) {
  const [stream, setStream] = useState(null),
    [share, setShare] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const video = useRef(),
    generation = useRef(0),
    owned = useRef(null);
  useEffect(
    () => () => {
      generation.current++;
      owned.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    if (!connected) setShare(false);
  }, [connected]);
  useEffect(() => {
    if (!share || !connected || !stream) return;
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const timer = setInterval(() => {
      if (video.current?.readyState < 2) return;
      canvas.getContext("2d").drawImage(video.current, 0, 0, 320, 240);
      const data = canvas.toDataURL("image/jpeg", 0.45).split(",")[1];
      if (data.length <= 48000) onFrame(data);
    }, 1500);
    return () => clearInterval(timer);
  }, [share, connected, stream, onFrame]);
  async function toggle() {
    if (stream) {
      generation.current++;
      stream.getTracks().forEach((t) => t.stop());
      setStream(null);
      setShare(false);
      return;
    }
    setBusy(true);
    setError("");
    const token = ++generation.current;
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, frameRate: 1 },
        audio: false,
      });
      if (token !== generation.current) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      owned.current = next;
      setStream(next);
    } catch {
      setError(
        "Camera preview is unavailable. You can continue the assessment.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="workspace-side session-sidebar">
      <section className="panel">
        <div className="panel-heading">
          <h2>Session controls</h2>
          <span id="mode-badge" className="tag">
            {
              {
                screen: "Answer choices",
                chat: "Text conversation",
                voice: "Voice conversation",
              }[mode]
            }
          </span>
        </div>
        <div className="camera-preview">
          <video
            ref={video}
            autoPlay
            playsInline
            muted
            hidden={!stream}
            width="320"
          />
          {!stream && <span>Camera off</span>}
        </div>
        <button className="button outline" disabled={busy} onClick={toggle}>
          {stream ? "Turn camera off" : "Turn camera on"}
        </button>
        <button
          className="button outline"
          disabled={!connected}
          onClick={onDisconnect}
        >
          Disconnect conversation
        </button>
        <label className="camera-share-label">
          <input
            type="checkbox"
            disabled={!stream || !connected}
            checked={share}
            onChange={(e) => setShare(e.target.checked)}
          />
          Share camera frames with Gemini
        </label>
        <p>
          {share
            ? "Sharing camera frames. Turn off sharing at any time."
            : "Preview stays on this device unless sharing is enabled."}{" "}
          Camera images never determine scores.
        </p>
        <Notice>{error}</Notice>
      </section>
    </aside>
  );
}
function Speech({ q, language, onAnswer }) {
  const [status, setStatus] = useState(""),
    ref = useRef(),
    latest = useRef({ q, onAnswer });
  latest.current = { q, onAnswer };
  useEffect(() => {
    ref.current = new BrowserSpeech({
      onStatus: setStatus,
      onText: (text) => {
        const { q, onAnswer } = latest.current;
        const value = matchSpokenOption(text, q.options);
        if (value === null)
          setStatus(
            `Heard: “${text}”. Choose a response on screen; no answer was saved.`,
          );
        else onAnswer(value);
      },
    });
    return () => {
      ref.current.stop();
      globalThis.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => {
    ref.current?.stop();
    globalThis.speechSynthesis?.cancel();
  }, [q.id, language]);
  function read() {
    ref.current.stop();
    globalThis.speechSynthesis?.cancel();
    if (!globalThis.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(
      [q.context_text, q.text, ...q.options.map((o) => o.label)]
        .filter(Boolean)
        .join(". "),
    );
    u.lang = speechLocale(language);
    speechSynthesis.speak(u);
  }
  return (
    <div className="session-assist">
      <button className="button outline" onClick={read}>
        Read question and choices
      </button>
      {answerType(q) === "single_choice" && (
        <button
          className="button outline"
          onClick={() => ref.current.listen(language)}
        >
          Speak an answer choice
        </button>
      )}
      <button
        className="button outline"
        onClick={() => {
          ref.current.stop();
          globalThis.speechSynthesis?.cancel();
        }}
      >
        Stop speech
      </button>
      <p role="status">{status}</p>
      <p>
        Optional browser speech tools may use your browser’s speech service.
      </p>
    </div>
  );
}
export default function Session() {
  const id = new URLSearchParams(location.search).get("prescriptionId"),
    s = useSession(id);
  const { state, rx, config } = s;
  const [text, setText] = useState(""),
    [exit, setExit] = useState(false),
    [edit, setEdit] = useState(null),
    log = useRef(),
    leaving = useRef(false);
  const active = state?.status === "draft";
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [s.messages]);
  useEffect(() => {
    if (!active) return;
    const prevent = (e) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", prevent);
    return () => removeEventListener("beforeunload", prevent);
  }, [active]);
  const back = `/?view=reports&patient=${rx?.patientId || ""}`;
  function askExit() {
    s.suspend();
    setExit(true);
  }
  function leave() {
    leaving.current = true;
    s.disconnect();
    location.assign(back);
  }
  const d = state && presentation(state.definition, state.language),
    labels = state && sessionLabels(state.definition, state.language),
    index = state ? currentQuestionIndex(state.definition, state.answers) : -1,
    complete = state?.status === "completed",
    review = active && index === -1;
  return (
    <>
      <header className="session-topbar">
        <button
          className="session-logo react-link"
          onClick={() => (active ? askExit() : location.assign("/"))}
        >
          <img src="/assets/openmind-mark.svg" alt="" />
          OpenMind
        </button>
        <button
          className="button outline"
          onClick={() => (active ? askExit() : location.assign(back))}
        >
          ← Back to patient
        </button>
      </header>
      <main className="session-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">PATIENT ASSESSMENT</p>
            <h1 id="session-title">{d?.title || "Preparing assessment…"}</h1>
            <p>
              For {rx?.patient.name} {d && `· ${d.questions.length} questions`}
            </p>
          </div>
        </div>
        <Notice>{s.error}</Notice>
        {!state && !s.busy && (
          <button className="button primary" onClick={() => location.reload()}>
            Retry loading assessment
          </button>
        )}
        {state && (
          <>
            {!complete && (
              <section className="panel session-setup session-preferences started">
                <div className="session-preference-fields">
                  <label className="language-select">
                    Language
                    <select
                      id="session-language"
                      disabled={s.busy}
                      value={state.language}
                      onChange={(e) =>
                        s.preferences({ language: e.target.value })
                      }
                    >
                      {config.languages.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset
                    id="session-modes"
                    className="session-mode-switch"
                    disabled={s.busy}
                  >
                    <legend>Answer using</legend>
                    {[
                      ["screen", "Answer choices"],
                      ["chat", "Text conversation"],
                      ["voice", "Voice conversation"],
                    ].map(([mode, title]) => (
                      <label key={mode}>
                        <input
                          type="radio"
                          name="mode"
                          value={mode}
                          checked={state.sessionMode === mode}
                          disabled={
                            mode !== "screen" && !config.geminiConfigured
                          }
                          onChange={() => s.preferences({ mode })}
                        />
                        <span>
                          <SessionIcon
                            name={
                              { screen: "choices", chat: "chat", voice: "mic" }[
                                mode
                              ]
                            }
                          />
                          {title}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <button
                    className="button outline pause-assessment"
                    onClick={askExit}
                  >
                    <SessionIcon name="pause" />
                    Pause assessment
                  </button>
                </div>
                <p className="muted-text">
                  Switch language or response mode at any time. Saved answers
                  stay in place.
                </p>
                {s.busy && <p role="status">Saving changes…</p>}
              </section>
            )}
            {complete ? (
              <section id="session-complete" className="panel completion-panel">
                <span className="completion-icon">✓</span>
                <h2>Assessment submitted</h2>
                <p>Responses are saved to this patient's record.</p>
                <div id="completed-report">
                  {state.calculatedResults?.metrics?.length ? (
                    <>
                      <p>{state.calculatedResults.label}</p>
                      <Scores metrics={state.calculatedResults.metrics} />
                    </>
                  ) : (
                    <p>
                      {state.score == null
                        ? "Responses saved. No numeric result is available."
                        : `Score: ${state.score} / ${d.scoring.max}`}
                    </p>
                  )}
                  <ReportLinks id={state.id} />
                </div>
                <a
                  className="button primary"
                  href={`/?view=analytics&patient=${state.patientId}&session=${state.id}`}
                >
                  View analytics
                </a>
                <a className="button outline" href={back}>
                  Back to patient reports
                </a>
              </section>
            ) : review ? (
              <section id="session-review" className="panel">
                <h2>{labels.review}</h2>
                <p>{labels.reviewHint}</p>
                {d.questions.map(
                  (q, i) =>
                    visibleQuestion(state.definition, state.answers, q) && (
                      <div className="review-row" key={q.id}>
                        <h3>{q.text}</h3>
                        {edit === q.id ? (
                          <Answer
                            key={`${q.id}-${state.revision}`}
                            q={q}
                            value={state.answers[i]}
                            disabled={s.busy}
                            labels={labels}
                            onSave={async (v) => {
                              const saved = await s.answer(q.id, v);
                              if (saved) setEdit(null);
                            }}
                          />
                        ) : (
                          <>
                            <p>{responseLabel(q, state.answers[i])}</p>
                            <button
                              className="button outline"
                              disabled={s.busy}
                              onClick={() => setEdit(q.id)}
                            >
                              Edit response
                            </button>
                          </>
                        )}
                      </div>
                    ),
                )}
                <button
                  id="save-assessment"
                  className="button primary"
                  disabled={s.busy}
                  onClick={s.finalize}
                >
                  {s.busy ? labels.submitting : labels.submit}
                </button>
              </section>
            ) : (
              <div className="assessment-workspace">
                <div className="assessment-main">
                  <div
                    className={`question-chat-grid ${state.sessionMode === "screen" ? "screen-only" : ""}`}
                  >
                    <section className="panel question-panel">
                      <div className="panel-heading">
                        <span className="eyebrow">
                          {formatLabel(labels.question, {
                            number: index + 1,
                            total: d.questions.length,
                          })}
                        </span>
                        <span className="tag">Saved automatically</span>
                      </div>
                      <progress max={d.questions.length} value={index} />
                      <p className="muted-text">
                        {d.questions[index].context_text}
                      </p>
                      <h2 id="question-title">{d.questions[index].text}</h2>
                      <p className="muted-text">{d.referencePeriod}</p>
                      <Answer
                        key={`${state.revision}-${d.questions[index].id}`}
                        q={d.questions[index]}
                        value={state.answers[index]}
                        disabled={s.busy}
                        labels={labels}
                        onSave={(v) => s.answer(d.questions[index].id, v)}
                      />
                      {state.sessionMode === "screen" && !s.busy && (
                        <Speech
                          q={d.questions[index]}
                          language={state.language}
                          onAnswer={(v) => s.answer(d.questions[index].id, v)}
                        />
                      )}
                      <details>
                        <summary>Original wording</summary>
                        <p>{state.definition.questions[index].text}</p>
                      </details>
                    </section>
                    {state.sessionMode !== "screen" && (
                      <section className="panel session-chat">
                        <div className="conversation-heading">
                          <h2>{labels.conversation}</h2>
                          <div className="conversation-controls">
                            <p
                              id="conversation-status"
                              className="conversation-status"
                              role="status"
                            >
                              {s.connection === "connected"
                                ? state.sessionMode === "voice"
                                  ? s.muted
                                    ? "Microphone muted"
                                    : "Microphone on · Speak your answer"
                                  : "Ready for your reply"
                                : s.connection}
                            </p>
                            {s.connection === "offline" ||
                            s.connection === "paused" ? (
                              <button
                                id="session-start"
                                className="button primary"
                                disabled={s.busy}
                                onClick={() => s.connect()}
                              >
                                {state.sessionMode === "voice"
                                  ? "Connect voice"
                                  : "Reconnect conversation"}
                              </button>
                            ) : (
                              <button
                                className="button outline"
                                onClick={s.disconnect}
                              >
                                Disconnect
                              </button>
                            )}
                            {state.sessionMode === "voice" && (
                              <button
                                id="microphone-toggle"
                                className="button outline"
                                disabled={s.connection !== "connected"}
                                aria-pressed={s.muted}
                                onClick={s.toggleMute}
                              >
                                {s.muted ? "Unmute" : "Mute microphone"}
                              </button>
                            )}
                          </div>
                        </div>
                        <div ref={log} className="chat-log" role="log">
                          {s.messages.map((m, i) => (
                            <p
                              key={i}
                              className={`chat-message ${m.speaker === "You" ? "user" : "assistant"}`}
                            >
                              <strong>{m.speaker}: </strong>
                              {m.text}
                            </p>
                          ))}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (text.trim()) {
                              s.send(text.trim());
                              setText("");
                            }
                          }}
                        >
                          <label>
                            {labels.response}
                            <textarea
                              id="session-text"
                              maxLength={1000}
                              rows={3}
                              placeholder="Type your response…"
                              value={text}
                              disabled={s.busy || s.connection !== "connected"}
                              onChange={(e) => setText(e.target.value)}
                            />
                          </label>
                          <button
                            id="session-send"
                            className="button primary"
                            disabled={
                              s.busy ||
                              s.connection !== "connected" ||
                              !text.trim()
                            }
                          >
                            {labels.send}
                          </button>
                        </form>
                      </section>
                    )}
                  </div>
                </div>
                <Camera
                  mode={state.sessionMode}
                  connected={
                    state.sessionMode === "voice" &&
                    s.connection === "connected" &&
                    !exit
                  }
                  onFrame={s.cameraFrame}
                  onDisconnect={s.disconnect}
                />
              </div>
            )}
          </>
        )}
      </main>
      {exit && (
        <Modal
          title="Pause assessment?"
          onClose={() => {
            setExit(false);
            s.resume();
          }}
        >
          <p>
            Your saved answers and progress will be kept. Choose Resume
            assessment in the patient’s reports to continue later.
          </p>
          <button
            className="button outline"
            onClick={() => {
              setExit(false);
              s.resume();
            }}
          >
            Continue assessment
          </button>
          <button className="button primary" disabled={s.busy} onClick={leave}>
            Save progress and leave
          </button>
        </Modal>
      )}
    </>
  );
}
