import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { WebSocketServer } from "ws";
import { openWorkspaceStore } from "../src/storage/sqlite/workspace-store.js";
import { createWorkspaceApi } from "../src/workspace/api.js";
import { STATIC_ASSETS } from "../src/http/static-assets.js";
import { records } from "../src/workspace/catalogue.js";
import { currentQuestionIndex } from "../public/shared/answers.js";
const publicRoot = fileURLToPath(new URL("../public/", import.meta.url));

test(
  "React workflow: patients, records, prescribe, preferences, submission, analytics and PDF",
  {
    timeout: 120000,
    skip:
      !existsSync(chromium.executablePath()) ||
      !existsSync(publicRoot + "react/app.js"),
  },
  async () => {
    const store = openWorkspaceStore(":memory:", { seed: false });
    const patient = store.createPatient({
      name: "Synthetic React Patient",
      historySummary: "Synthetic history",
    });
    const fas = [...records.values()].find((r) =>
      r.definition.id.includes("fatigue-assessment-scale-fas"),
    ).definition;
    let api;
    const server = http.createServer(async (req, res) => {
      if (req.url.startsWith("/api/")) return api.handle(req, res);
      const path = STATIC_ASSETS[new URL(req.url, "http://localhost").pathname];
      if (!path) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        "content-type",
        path.endsWith(".js")
          ? "text/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : path.endsWith(".svg")
              ? "image/svg+xml"
              : "text/html",
      );
      res.end(readFileSync(publicRoot + path));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port,
      base = `http://127.0.0.1:${port}`;
    api = createWorkspaceApi(":memory:", {
      store,
      port,
      apiKey: "synthetic-test-double",
      recommend: async () => ({
        reply: "Synthetic recommendation",
        suggestions: [],
        primaryAssessmentId: fas.id,
      }),
      translations: {
        async localize(d, language) {
          if (language === "ta")
            throw Object.assign(Error("Synthetic translation failure"), {
              status: 503,
            });
          return {
            ...d,
            localized: {
              language,
              title: d.title,
              instructions: d.instructions,
              referencePeriod: d.referencePeriod,
              questions: d.questions.map((q) => ({
                ...q,
                text: language === "hi" ? `हिन्दी ${q.text}` : q.text,
                contextText: q.context_text,
                options: q.options,
              })),
            },
          };
        },
      },
    });
    const ws = new WebSocketServer({ server });
    ws.on("connection", (socket, req) => {
      const id = new URL(req.url, base).searchParams.get("sessionId");
      socket.send(JSON.stringify({ type: "status", status: "connected" }));
      socket.on("message", (bytes, binary) => {
        if (binary) return;
        const m = JSON.parse(bytes.toString());
        if (m.type !== "text") return;
        let s = store.get(id);
        const q =
          s.definition.questions[currentQuestionIndex(s.definition, s.answers)];
        s = store.answer(
          id,
          {
            questionId: q.id,
            value: q.options[0].value,
            revision: s.revision,
            summary: "Synthetic conversation response",
          },
          "gemini",
        );
        socket.send(
          JSON.stringify({
            type: "transcript",
            speaker: "gemini",
            text: "Response saved.",
          }),
        );
        socket.send(JSON.stringify({ type: "state", state: s }));
      });
    });
    const browser = await chromium.launch({
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      permissions: ["microphone", "camera"],
    });
    const page = await context.newPage();
    const errors = [],
      external = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (!r.url().startsWith(base)) external.push(r.url());
    });
    page.on("dialog", (d) => d.accept());
    try {
      await page.goto(base);
      await page
        .getByRole("radio", { name: /Synthetic React Patient/ })
        .click();
      await page.screenshot({
        path: "/tmp/phq-restored-patients.png",
        fullPage: true,
      });
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("heading", { name: "Patient overview" }).waitFor();
      assert.equal(await page.locator(".sidebar-collapsed").count(), 1);
      await page
        .getByRole("button", { name: "Add clinical history", exact: true })
        .click();
      await page
        .getByLabel("Clinical history", { exact: true })
        .fill("Synthetic follow-up history");
      await page.getByRole("button", { name: "Save patient record" }).click();
      await page
        .getByRole("button", { name: "Record history", exact: true })
        .click();
      await page
        .locator("dialog summary")
        .filter({ hasText: /Version 2/ })
        .waitFor();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.screenshot({
        path: "/tmp/phq-restored-prescribe.png",
        fullPage: true,
      });
      await page.getByLabel("Choose an assessment", { exact: true }).click();
      await page.locator("#assessment-search").fill("Fatigue Assessment Scale");
      await page
        .locator(".assessment-row")
        .filter({ hasText: fas.title })
        .getByRole("radio")
        .click();
      await page.locator("#prescribe-button").click();
      await page.getByRole("link", { name: /Start assessment/ }).click();
      await page.locator("#question-title").waitFor();
      await page.screenshot({
        path: "/tmp/phq-restored-session.png",
        fullPage: true,
      });
      await page.locator(".workspace-option input").first().click();
      await page.waitForFunction(() =>
        document
          .querySelector("#question-title")
          ?.textContent.includes("tired very quickly"),
      );
      const sessionId = store.sessions(patient.id)[0].id;
      await page
        .getByRole("button", { name: "Pause assessment", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Save progress and leave", exact: true })
        .click();
      await page
        .getByRole("link", { name: "Resume assessment", exact: true })
        .click();
      await page.locator("#question-title").waitFor();
      assert.equal(store.sessions(patient.id)[0].id, sessionId);
      assert.equal(
        store.get(sessionId).answers[0],
        fas.questions[0].options[0].value,
      );
      await page
        .getByRole("radio", { name: "Text conversation", exact: true })
        .click();
      await page.waitForFunction(
        () =>
          document.querySelector("#conversation-status")?.textContent ===
          "Ready for your reply",
      );
      await page
        .locator("#session-text")
        .fill("Synthetic response to the second question");
      await page.locator("#session-send").click();
      await page.waitForFunction(() =>
        document
          .querySelector("#question-title")
          ?.textContent.includes("much during the day"),
      );
      assert.equal(
        store.get(sessionId).answers[1],
        fas.questions[1].options[0].value,
      );
      await page.locator("#session-language").selectOption("hi");
      await page.waitForFunction(() =>
        document
          .querySelector("#question-title")
          ?.textContent.startsWith("हिन्दी"),
      );
      await page
        .getByRole("radio", { name: "Voice conversation", exact: true })
        .click();
      await page.waitForFunction(() =>
        document
          .querySelector("#conversation-status")
          ?.textContent.includes("Microphone on"),
      );
      await page.locator("#microphone-toggle").click();
      await page.waitForFunction(
        () =>
          document.querySelector("#conversation-status")?.textContent ===
          "Microphone muted",
      );
      await page
        .getByRole("radio", { name: "Answer choices", exact: true })
        .click();
      await page.locator("#session-language").selectOption("en");
      await page.waitForFunction(
        () =>
          !document
            .querySelector("#question-title")
            ?.textContent.startsWith("हिन्दी"),
      );
      await page.locator("#session-language").selectOption("ta");
      await page
        .getByRole("alert")
        .filter({ hasText: "Synthetic translation failure" })
        .waitFor();
      assert.equal(await page.locator("#session-language").inputValue(), "en");
      for (let i = 2; i < 10; i++) {
        await page.locator(".workspace-option input").first().click();
        if (i < 9)
          await page.waitForFunction(
            (text) =>
              document.querySelector("#question-title")?.textContent === text,
            fas.questions[i + 1].text,
          );
      }
      await page.locator("#session-review").waitFor();
      await page
        .getByRole("button", { name: "Edit response", exact: true })
        .nth(2)
        .click();
      await page
        .locator(".review-row")
        .nth(2)
        .locator("input[type=radio]")
        .nth(1)
        .click();
      await page.locator("#save-assessment").click();
      await page.locator("#session-complete").waitFor();
      assert.match(
        await page.locator("#completed-report").innerText(),
        /Total FAS Score: 19/,
      );
      assert.equal(store.get(sessionId).calculatedResults.metrics[0].value, 19);
      await page.reload();
      await page.locator("#session-complete").waitFor();
      await page
        .getByRole("link", { name: "View analytics", exact: true })
        .click();
      const frame = page.frameLocator(".pa-report-preview");
      await frame
        .getByRole("heading", { name: "Configured results" })
        .waitFor();
      assert.match(
        await frame.locator("body").innerText(),
        /Draft score — not clinically validated/,
      );
      assert.match(
        await page.locator("[data-part=scores]").innerText(),
        /19 \/ 50/,
      );
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        frame.getByRole("link", { name: "Download PDF", exact: true }).click(),
      ]);
      assert.match(download.suggestedFilename(), /\.pdf$/);
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "/tmp/phq-react-analytics.png",
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Assessment Library", exact: true })
        .click();
      await page
        .getByLabel("Search assessments", { exact: true })
        .fill("Fatigue Assessment Scale");
      await page
        .getByRole("button", { name: "Preview questions", exact: true })
        .click();
      await page
        .getByRole("heading", {
          name: "Fatigue Assessment Scale (FAS)",
          exact: true,
        })
        .first()
        .waitFor();
      await page
        .getByRole("button", { name: "Prescribe Test", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Import patient JSON", exact: true })
        .click();
      const doc = {
        digital_twin_report: {
          patient_id: "SYNTHETIC-REACT-IMPORT",
          sections: {
            clinical__notes_summary: {
              patient_profile: {
                name: "Synthetic imported record",
                age: 30,
                gender: "Female",
              },
              executive_summary: "Synthetic JSON import",
            },
            extra: { preserved: true },
          },
        },
      };
      await page.getByLabel("JSON report", { exact: true }).setInputFiles({
        name: "synthetic.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(doc)),
      });
      await page
        .getByRole("button", { name: "Preview import", exact: true })
        .click();
      await page.getByRole("button", { name: "Save patient record" }).click();
      await page
        .getByRole("heading", {
          name: "Synthetic imported record",
          exact: true,
        })
        .waitFor();
      const imported = store
        .listPatients()
        .find((p) => p.name === "Synthetic imported record");
      const entry = store.patientRecords(imported.id)[0];
      assert.deepEqual(
        store.patientRecord(imported.id, entry.id).document,
        doc,
      );
      await page.locator("dialog").waitFor({ state: "detached" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("#prescribe-button").scrollIntoViewIfNeeded();
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "/tmp/phq-react-mobile.png",
        fullPage: true,
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
    } catch (error) {
      await page.screenshot({
        path: "/tmp/phq-react-failure.png",
        fullPage: true,
      });
      throw error;
    } finally {
      for (const s of ws.clients) s.terminate();
      await browser.close();
      await new Promise((r) => ws.close(r));
      await new Promise((r) => server.close(r));
      api.close();
    }
  },
);
