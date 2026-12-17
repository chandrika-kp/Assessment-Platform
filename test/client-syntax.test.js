import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { copy } from "../public/legacy/i18n.js";

test("browser scripts parse and the assessment screen has its referenced controls", () => {
  const publicRoot = new URL("../public/", import.meta.url);
  for (const name of readdirSync(publicRoot, { recursive: true }).filter(
    (name) => name.endsWith(".js"),
  )) {
    const path = fileURLToPath(new URL(name, publicRoot));
    execFileSync(process.execPath, ["--check", path], { stdio: "pipe" });
  }
  const html = readFileSync(
    new URL("../public/legacy/index.html", import.meta.url),
    "utf8",
  );
  const app = readFileSync(
    new URL("../public/legacy/app.js", import.meta.url),
    "utf8",
  );
  for (const [, id] of app.matchAll(/\$\('([^']+)'\)/g)) {
    assert.match(html, new RegExp(`id="${id}"`), `Missing control ${id}`);
  }
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(copy.en[key], `Missing English text for ${key}`);
    assert.ok(copy.hi[key], `Missing Hindi text for ${key}`);
  }
  const analytics = readFileSync(
    new URL("../public/workspace/analytics.js", import.meta.url),
    "utf8",
  );
  for (const [, id] of analytics.matchAll(/find\(["']([^"']+)["']\)/g)) {
    assert.match(
      analytics,
      new RegExp(`data-part="${id}"`),
      `Missing analytics control ${id}`,
    );
  }
  const draftHtml = readFileSync(
    new URL("../public/legacy/draft-live.html", import.meta.url),
    "utf8",
  );
  const draftScript = readFileSync(
    new URL("../public/legacy/draft-live.js", import.meta.url),
    "utf8",
  );
  for (const [, id] of draftScript.matchAll(/\$\('([^']+)'\)/g)) {
    assert.match(
      draftHtml,
      new RegExp(`id="${id}"`),
      `Missing live draft control ${id}`,
    );
  }
  assert.match(html, /<option value="hi">हिन्दी<\/option>/);
});

test("active pages load the React entry point without the retired DOM controllers", () => {
  for (const name of ["workspace", "session"]) {
    const html = readFileSync(
      new URL(`../public/${name}/index.html`, import.meta.url),
      "utf8",
    );
    assert.match(html, /id="root"/);
    assert.match(html, /type="module" src="\/react\/app\.js"/);
    assert.doesNotMatch(html, /src="\/(?:workspace|session)\/app\.js"/);
  }
});
