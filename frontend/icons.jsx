import React from "react";
const paths = {
  book: "M4 4.5h6.5A3.5 3.5 0 0 1 14 8v11H7a3 3 0 0 0-3 1V4.5Zm16 0h-3a3 3 0 0 0-3 3V19h3a3 3 0 0 1 3 1V4.5ZM4 20h16",
  edit: "M4 20h16M5 16.5l.5-4L16.8 1.2l4 4L9.5 16.5l-4.5.5Zm9.5-13 4 4",
  sliders:
    "M3 6h8m4 0h6M3 18h4m4 0h10M11 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM7 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z",
  clipboard:
    "M9 4H6a2 2 0 0 0-2 2v15h16V6a2 2 0 0 0-2-2h-3M9 2h6v4H9V2Zm-1 9h8M8 15h8",
  add: "M5 3h9l4 4v5M5 3v18h8M14 3v5h4M18 15v7m-3.5-3.5h7",
  chart: "M4 3v18h17M8 16v-5m5 5V7m5 9V4",
  library: "M4 5h5v15H4zM10 3h5v17h-5zM16 7h4v13h-4z",
};
export function Icon({ name, className = "nav-icon" }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 24 24">
      <path d={paths[name]} />
    </svg>
  );
}

const sessionPaths = {
  mic: [
    "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5Z",
    "M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
  ],
  muted: [
    "m3 3 18 18",
    "M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v5M5 10v2a7 7 0 0 0 12 5M19 10v2M12 19v3M8 22h8",
  ],
  chat: ["M4 4h16v12H9l-5 4V4Z", "M8 8h8M8 12h5"],
  pause: ["M8 5v14M16 5v14"],
  choices: ["M8 6h12M8 12h12M8 18h12", "M3 6h1M3 12h1M3 18h1"],
  connecting: ["M20 12a8 8 0 1 1-8-8"],
};
export function SessionIcon({ name }) {
  return (
    <svg
      className="session-control-icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
    >
      {sessionPaths[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
