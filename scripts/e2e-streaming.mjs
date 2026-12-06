#!/usr/bin/env node
/**
 * End-to-end check for the streaming pipeline in a real browser.
 *
 * Prerequisites:
 *   1. `npm run build && npx vite preview --port 4173`
 *   2. Headless Chrome with `--remote-debugging-port=9222`
 *
 * Usage:
 *   E2E_FILE=/tmp/data-tool-e2e/input.csv node scripts/e2e-streaming.mjs
 *
 * E2E_MODE=small checks the in-memory path; the default checks the large-file
 * OPFS path. It uploads through the real <input type="file">, waits for the
 * worker, checks the preview and output, measures main-thread responsiveness
 * and JS heap, then exercises the download button.
 */
import { mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cdpBase = process.env.E2E_CDP ?? "http://127.0.0.1:9222";
const pageUrl = process.env.E2E_URL ?? "http://localhost:4173/";
const filePath = resolve(process.env.E2E_FILE ?? "");
const timeoutMs = Number(process.env.E2E_TIMEOUT_MS ?? "600000");
const mode = process.env.E2E_MODE ?? "large";

if (!process.env.E2E_FILE) {
  console.error("Set E2E_FILE to a large input file");
  process.exit(1);
}

const fileSize = statSync(filePath).size;
console.log(`[e2e] file=${filePath} size=${(fileSize / 1024 / 1024).toFixed(1)} MB`);

const json = async (url, init) => {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
};

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

const target = await json(`${cdpBase}/json/new?${encodeURIComponent(pageUrl)}`, {
  method: "PUT",
});
const socket = new WebSocket(target.webSocketDebuggerUrl);

await new Promise((resolvePromise, rejectPromise) => {
  socket.addEventListener("open", resolvePromise, { once: true });
  socket.addEventListener("error", rejectPromise, { once: true });
});

let nextId = 0;
const pending = new Map();

socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve: resolvePromise, reject: rejectPromise } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) rejectPromise(new Error(JSON.stringify(message.error)));
    else resolvePromise(message.result);
  }
});

const send = (method, params = {}) =>
  new Promise((resolvePromise, rejectPromise) => {
    const id = ++nextId;
    pending.set(id, { resolve: resolvePromise, reject: rejectPromise });
    socket.send(JSON.stringify({ id, method, params }));
  });

const evaluate = async (expression, awaitPromise = false) => {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      result.exceptionDetails.exception?.description ??
        result.exceptionDetails.text ??
        "evaluate failed",
    );
  }
  return result.result.value;
};

await send("Runtime.enable");
await send("Page.enable");
await send("DOM.enable");
await send("Performance.enable");

for (let attempt = 0; attempt < 100; attempt += 1) {
  const ready = await evaluate(
    `document.readyState === "complete" && !!document.querySelector('input[type=file]')`,
  );
  if (ready) break;
  await sleep(100);
}

await evaluate(
  `(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const [name] of root.entries()) {
      if (name.startsWith("data-tool-output-")) await root.removeEntry(name);
    }
    return true;
  })()`,
  true,
);

await evaluate(`(() => {
  window.__e2eHeartbeat = { last: performance.now(), maxGap: 0, ticks: 0 };
  window.__e2eTimer = setInterval(() => {
    const now = performance.now();
    const gap = now - window.__e2eHeartbeat.last;
    if (gap > window.__e2eHeartbeat.maxGap) window.__e2eHeartbeat.maxGap = gap;
    window.__e2eHeartbeat.last = now;
    window.__e2eHeartbeat.ticks += 1;
  }, 50);
  return true;
})()`);

const documentNode = await send("DOM.getDocument", { depth: -1 });
const inputNode = await send("DOM.querySelector", {
  nodeId: documentNode.root.nodeId,
  selector: 'input[type="file"]',
});
if (!inputNode.nodeId) throw new Error("file input not found");

const metrics = async () => {
  const result = await send("Performance.getMetrics");
  const map = Object.fromEntries(result.metrics.map((entry) => [entry.name, entry.value]));
  return {
    heapUsed: map.JSHeapUsedSize ?? 0,
    heapTotal: map.JSHeapTotalSize ?? 0,
    nodes: map.Nodes ?? 0,
  };
};

let peakHeap = 0;
const heapSampler = setInterval(async () => {
  try {
    const sample = await metrics();
    peakHeap = Math.max(peakHeap, sample.heapUsed);
  } catch {
    // Sampling is best-effort.
  }
}, 1000);

const startedAt = Date.now();
await send("DOM.setFileInputFiles", {
  files: [filePath],
  nodeId: inputNode.nodeId,
});

const readState = () =>
  evaluate(`(() => {
    const query = (selector) => document.querySelector(selector);
    const buttons = [...document.querySelectorAll("button")];
    const download = buttons.find((button) => /^Download/i.test(button.textContent || ""));
    const copy = buttons.find((button) => /^Copy (CSV|JSON|TSV)/i.test(button.textContent || ""));
    const textarea = query(".editor__input");
    return {
      fileCard: !!query(".editor__file-card"),
      textareaLength: textarea ? textarea.value.length : 0,
      preview: !!query(".preview-table"),
      copyDisabled: copy ? copy.disabled : null,
      fileName: query(".editor__file-card-copy strong")?.textContent ?? null,
      phase: query(".stream-progress__phase")?.textContent ?? null,
      percent: query(".stream-progress__percent")?.textContent ?? null,
      stats: query(".stream-progress__stats")?.innerText ?? null,
      foot: query(".preview__foot")?.innerText ?? null,
      note: query(".stream-progress__note")?.textContent ?? null,
      error: query(".output-state__message")?.textContent ?? null,
      downloadDisabled: download ? download.disabled : null,
      heartbeat: window.__e2eHeartbeat
        ? { maxGap: window.__e2eHeartbeat.maxGap, ticks: window.__e2eHeartbeat.ticks }
        : null,
    };
  })()`);

const waitUntilDone = async (start) => {
  let lastLogAt = 0;
  let state;

  for (;;) {
    state = await readState();
    const elapsed = Date.now() - start;

    if (Date.now() - lastLogAt > 2000) {
      lastLogAt = Date.now();
      console.log(
        `[e2e +${(elapsed / 1000).toFixed(1)}s] ` +
          `fileCard=${state.fileCard} phase=${state.phase} percent=${state.percent} ` +
          `downloadDisabled=${state.downloadDisabled} ` +
          `maxGap=${state.heartbeat?.maxGap?.toFixed(0)}ms`,
      );
    }

    if (state.error) {
      throw new Error(`conversion error: ${state.error}`);
    }

    if (mode === "small") {
      if (state.preview && state.copyDisabled === false) return state;
    } else if (state.downloadDisabled === false || state.phase === "Finished") {
      return state;
    }

    if (elapsed > timeoutMs) {
      throw new Error("timed out waiting for the conversion");
    }

    await sleep(250);
  }
};

let state = await waitUntilDone(startedAt);
const firstPassMs = Date.now() - startedAt;

const switchTo = mode === "small" ? undefined : process.env.E2E_SWITCH_TO;
if (switchTo) {
  const target = switchTo.toUpperCase();
  const clicked = await evaluate(`(() => {
    const group = [...document.querySelectorAll('[role="group"]')].find(
      (candidate) => candidate.getAttribute("aria-label") === "Output format",
    );
    const button = group
      ? [...group.querySelectorAll("button")].find((candidate) =>
          (candidate.textContent || "").toUpperCase().includes("${target}"),
        )
      : null;
    if (button) button.click();
    return !!button;
  })()`);
  if (!clicked) throw new Error(`output format ${target} not found`);

  // Wait for the new job to leave the finished state, then for it to finish.
  for (let attempt = 0; attempt < 30; attempt += 1) {
    state = await readState();
    if (state.phase !== "Finished") break;
    await sleep(100);
  }
  const secondStarted = Date.now();
  state = await waitUntilDone(secondStarted);
  console.log(`[e2e] switched output to ${target} in ${Date.now() - secondStarted} ms`);
}

clearInterval(heapSampler);
const totalMs = Date.now() - startedAt;

const outputs = await evaluate(
  `(async () => {
    const root = await navigator.storage.getDirectory();
    const entries = [];
    for await (const [name, handle] of root.entries()) {
      if (!name.startsWith("data-tool-output-")) continue;
      const file = await handle.getFile();
      entries.push({ name, size: file.size, type: file.type });
    }
    return entries;
  })()`,
  true,
);

const after = await metrics();

await evaluate(`document.getElementById("converter")?.scrollIntoView({ block: "start" }); true`);
await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 1400,
  deviceScaleFactor: 1,
  mobile: false,
});
await sleep(500);
const screenshot = await send("Page.captureScreenshot", {
  format: "png",
  captureBeyondViewport: true,
});
const screenshotPath = join(tmpdir(), "data-tool-large-mode.png");
writeFileSync(screenshotPath, Buffer.from(screenshot.data, "base64"));

const downloadDir = mkdtempSync(join(tmpdir(), "data-tool-download-"));
try {
  await send("Page.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: downloadDir,
  });
} catch {
  // Some Chrome versions only expose this on the browser target.
}

await evaluate(`(() => {
  const button = [...document.querySelectorAll("button")].find((candidate) =>
    /^Download/i.test(candidate.textContent || ""),
  );
  if (button) button.click();
  return true;
})()`);

await sleep(3000);
const downloads = readdirSync(downloadDir).map((name) => ({
  name,
  size: statSync(join(downloadDir, name)).size,
}));

console.log(
  JSON.stringify(
    {
      mode,
      totalMs,
      throughputMbPerSecond: (fileSize / 1024 / 1024) / (totalMs / 1000),
      state,
      outputs,
      downloads,
      peakHeapMb: peakHeap / 1024 / 1024,
      heapAfterMb: after.heapUsed / 1024 / 1024,
      heapTotalMb: after.heapTotal / 1024 / 1024,
      domNodes: after.nodes,
      screenshotPath,
    },
    null,
    2,
  ),
);

await send("Page.close").catch(() => undefined);
socket.close();
