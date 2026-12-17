import React from "react";
import { createRoot } from "react-dom/client";
import Workspace from "./workspace.jsx";
import Session from "./session.jsx";
import "./style.css";
class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <main className="session-page">
        <h1>This screen could not load</h1>
        <p role="alert">{this.state.error.message}</p>
        <button className="button primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
const session = ["/workspace-session.html", "/session/index.html"].includes(
  location.pathname,
);
document.body.className = `workspace-ui ${session ? "assessment-session-ui" : ""}`;
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>{session ? <Session /> : <Workspace />}</ErrorBoundary>,
);
