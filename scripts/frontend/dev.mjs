import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("../../", import.meta.url));
// Build before starting the server so the first page load always has assets.
const { context } = await import("esbuild");
const options = {
  absWorkingDir: cwd,
  entryPoints: ["frontend/main.jsx"],
  bundle: true,
  outdir: "public/react",
  entryNames: "app",
  format: "esm",
  target: ["es2022"],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  logLevel: "info",
};
const ctx = await context(options);
await ctx.rebuild();
await ctx.watch();
const server = spawn(
  process.execPath,
  ["--watch", "--env-file-if-exists=.env", "src/server.js"],
  { cwd, stdio: "inherit" },
);
let stopping = false;
async function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  server.kill(signal);
  await ctx.dispose();
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => stop(signal));
server.on("exit", async (code) => {
  await ctx.dispose();
  process.exitCode = code || 0;
});
