import { useEffect, useRef, useState } from "react";
import { api } from "./common.jsx";
import { LiveAudio } from "../public/session/audio.js";
import { currentQuestionIndex } from "../public/shared/answers.js";
import { requestedLanguage } from "../public/shared/language-guard.js";

// Transport lifecycle is owned by this hook. Canonical answers remain on the server.
export function useSession(prescriptionId) {
  const [state, setState] = useState(null),
    [rx, setRx] = useState(null),
    [config, setConfig] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [connection, setConnection] = useState("offline"),
    [muted, setMuted] = useState(false),
    [messages, setMessages] = useState([]);
  const current = useRef(null),
    lock = useRef(false),
    socket = useRef(null),
    audio = useRef(null),
    generation = useRef(0),
    alive = useRef(true),
    pending = useRef(null),
    actions = useRef({}),
    paused = useRef(false);
  function accept(next) {
    if (!alive.current) return;
    if (
      current.current?.id === next.id &&
      current.current.revision > next.revision
    )
      return;
    current.current = next;
    setState(next);
  }
  function disconnect() {
    generation.current++;
    socket.current?.close();
    socket.current = null;
    audio.current?.close();
    audio.current = null;
    paused.current = false;
    if (alive.current) {
      setConnection("offline");
      setMuted(false);
    }
  }
  function add(speaker, text) {
    if (text?.trim()) setMessages((m) => [...m.slice(-199), { speaker, text }]);
  }
  async function connect(s = current.current) {
    disconnect();
    if (
      !s ||
      s.status !== "draft" ||
      s.sessionMode === "screen" ||
      currentQuestionIndex(s.definition, s.answers) === -1
    )
      return;
    const token = generation.current;
    setConnection("connecting");
    setError("");
    try {
      if (s.sessionMode === "voice") {
        const next = new LiveAudio((buffer) => {
          if (
            socket.current?.readyState === 1 &&
            socket.current.bufferedAmount < 64000
          )
            socket.current.send(buffer);
        });
        audio.current = next;
        await next.start();
        if (token !== generation.current || !alive.current) return;
        next.mute(true);
      }
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/workspace-ws?sessionId=${encodeURIComponent(s.id)}`,
      );
      socket.current = ws;
      ws.onmessage = (e) => {
        if (token !== generation.current || !alive.current) return;
        let m;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (m.type === "status") {
          if (m.status === "connected") {
            setConnection("connected");
            audio.current?.mute(false);
          } else if (m.status === "error") {
            setError(m.message);
            disconnect();
          }
        } else if (m.type === "state") accept(m.state);
        else if (m.type === "audio" && !paused.current)
          audio.current?.play(m.data);
        else if (m.type === "audio_interrupt") audio.current?.interrupt();
        else if (m.type === "transcript")
          add(
            ["you", "user", "participant"].includes(m.speaker)
              ? "You"
              : "Assessment assistant",
            m.text,
          );
        else if (m.type === "language_request") {
          add("You", m.text);
          actions.current.preferences({ language: m.language });
        } else if (m.type === "paused") {
          paused.current = true;
          audio.current?.mute(true);
          setConnection("paused");
          setError(m.message);
        }
      };
      ws.onclose = () => {
        if (token === generation.current) disconnect();
      };
      ws.onerror = () => {
        if (token === generation.current) {
          setError(
            "Conversation could not connect. Saved answers remain available.",
          );
          disconnect();
        }
      };
    } catch (e) {
      if (token === generation.current) {
        setError(e.message);
        disconnect();
      }
    }
  }
  async function mutate(path, body, method = "PATCH") {
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const s = current.current;
      const next = await api(`sessions/${s.id}/${path}`, {
        method,
        body: JSON.stringify({ ...body, revision: s.revision }),
      });
      accept(next);
      return next;
    } catch (e) {
      if (alive.current) {
        setError(e.message);
        try {
          accept(await api(`sessions/${current.current.id}`));
        } catch {}
      }
      return null;
    } finally {
      lock.current = false;
      if (alive.current) {
        setBusy(false);
        if (pending.current) {
          const next = pending.current;
          pending.current = null;
          setTimeout(() => actions.current.preferences(next), 0);
        }
      }
    }
  }
  async function preferences(change) {
    if (lock.current) {
      pending.current = { ...pending.current, ...change };
      return;
    }
    const s = current.current;
    if (!s || s.status !== "draft") return;
    const next = {
      language: change.language || s.language,
      mode: change.mode || s.sessionMode,
    };
    if (next.language === s.language && next.mode === s.sessionMode) return;
    disconnect();
    const updated = await mutate("preferences", next);
    if (updated) await connect(updated);
  }
  actions.current.preferences = preferences;
  function answer(questionId, value) {
    return mutate("answers", { questionId, value });
  }
  async function finalize() {
    const next = await mutate("finalize", {}, "POST");
    if (next) disconnect();
  }
  function send(text) {
    const lang = requestedLanguage(text);
    if (lang && lang !== current.current.language) {
      add("You", text);
      preferences({ language: lang });
      return;
    }
    if (socket.current?.readyState !== 1 || paused.current || lock.current)
      return;
    socket.current.send(JSON.stringify({ type: "text", text }));
    add("You", text);
  }
  function toggleMute() {
    setMuted((value) => {
      audio.current?.mute(!value || paused.current);
      if (!value && socket.current?.readyState === 1)
        socket.current.send(JSON.stringify({ type: "audio_end" }));
      return !value;
    });
  }
  function suspend() {
    audio.current?.mute(true);
    audio.current?.interrupt();
  }
  function resume() {
    audio.current?.mute(muted || paused.current);
  }
  function cameraFrame(data) {
    if (
      socket.current?.readyState === 1 &&
      !paused.current &&
      socket.current.bufferedAmount < 64000
    )
      socket.current.send(JSON.stringify({ type: "camera", data }));
  }
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    (async () => {
      setBusy(true);
      try {
        const [r, c] = await Promise.all([
          api(`prescriptions/${prescriptionId}`),
          api("catalogue"),
        ]);
        if (cancelled) return;
        setRx(r);
        setConfig(c);
        const s =
          r.session ||
          (await api(`prescriptions/${prescriptionId}/sessions`, {
            method: "POST",
            body: JSON.stringify({ language: "en", mode: "screen" }),
          }));
        if (cancelled) return;
        accept(s);
        if (s.sessionMode === "chat") connect(s);
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
      alive.current = false;
      disconnect();
    };
  }, [prescriptionId]);
  useEffect(() => {
    if (
      state &&
      (state.status === "completed" ||
        currentQuestionIndex(state.definition, state.answers) === -1)
    )
      disconnect();
  }, [state?.status, state?.answers]);
  return {
    state,
    rx,
    config,
    error,
    busy,
    connection,
    muted,
    messages,
    answer,
    preferences,
    finalize,
    connect,
    disconnect,
    send,
    toggleMute,
    suspend,
    resume,
    cameraFrame,
  };
}
