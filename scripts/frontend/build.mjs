import { build, context } from "esbuild";
import { fileURLToPath } from "node:url";
export const options = {
  absWorkingDir: fileURLToPath(new URL("../../", import.meta.url)),
  entryPoints: ["frontend/main.jsx"],
  bundle: true,
  outdir: "public/react",
  entryNames: "app",
  format: "esm",
  target: ["es2022"],
  jsx: "automatic",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
};
if (process.argv.includes("--watch")) {
  const ctx = await context(options);
  await ctx.watch();
} else await build(options);
