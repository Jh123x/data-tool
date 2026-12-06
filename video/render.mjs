import fs from "node:fs/promises";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { updateVideoManifest } from "../scripts/video-manifest.js";

const FLOW_IDS = ["json-to-csv", "csv-to-json", "tsv-to-csv"];

const toCompositionId = (id) =>
  id
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

const outputDir = path.resolve("public/videos");
await fs.mkdir(outputDir, { recursive: true });

const bundleLocation = await bundle({
  entryPoint: path.resolve("./video/src/index.ts"),
});

for (const flowId of FLOW_IDS) {
  const compositionId = toCompositionId(flowId);
  const composition = await selectComposition({
    serveUrl: bundleLocation,
    id: compositionId,
  });

  const videoPath = path.join(outputDir, `${flowId}.mp4`);
  const posterPath = path.join(outputDir, `${flowId}-poster.jpg`);

  console.log(`Rendering ${compositionId} (${composition.durationInFrames} frames)...`);
  await renderMedia({
    composition,
    serveUrl: bundleLocation,
    codec: "h264",
    crf: 22,
    pixelFormat: "yuv420p",
    concurrency: 2,
    overwrite: true,
    outputLocation: videoPath,
  });

  await renderStill({
    composition,
    serveUrl: bundleLocation,
    frame: 350,
    imageFormat: "jpeg",
    jpegQuality: 90,
    overwrite: true,
    output: posterPath,
  });

  console.log(`✅ ${flowId}.mp4 + poster`);
}

updateVideoManifest();
console.log("✅ All flow videos rendered");
console.log("✅ video/manifest.json updated (video section)");
