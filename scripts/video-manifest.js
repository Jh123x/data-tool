import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const manifestPath = path.join(root, "video/manifest.json");

const BELOW_THE_MAIN_SCREENSHOT = new Set([
  "AboutSection.tsx",
  "FaqSection.tsx",
  "VideoGuidesSection.tsx",
]);

const COMPONENT_FILES = readdirSync(path.join(root, "src/Components"))
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
  .filter((file) => !BELOW_THE_MAIN_SCREENSHOT.has(file))
  .sort()
  .map((file) => `src/Components/${file}`);

const VIDEO_SOURCES = [
  "video/render.mjs",
  "video/src/index.ts",
  "video/src/root.tsx",
  "video/src/scenes/FlowVideo.tsx",
  "video/src/scenes/consts.ts",
  "video/src/scenes/flowConfigs.ts",
];

const VIDEO_ASSETS = [
  "public/videos/json-to-csv.mp4",
  "public/videos/json-to-csv-poster.jpg",
  "public/videos/csv-to-json.mp4",
  "public/videos/csv-to-json-poster.jpg",
  "public/videos/tsv-to-csv.mp4",
  "public/videos/tsv-to-csv-poster.jpg",
];

const MAIN_SCREENSHOT_SOURCES = [
  "index.html",
  "vite.config.js",
  "src/App.tsx",
  "src/index.tsx",
  "src/styles.css",
  "src/theme.ts",
  "src/Logic/auto_detect_format.ts",
  "src/Logic/resolver.ts",
  "src/Logic/samples.ts",
  "src/Logic/storage.ts",
  "src/Logic/user_settings.ts",
  ...COMPONENT_FILES,
];

const VIDEO_GUIDES_SCREENSHOT_SOURCES = [
  "src/Components/VideoGuidesSection.tsx",
  "src/content/videos.json",
  "src/styles.css",
  ...VIDEO_ASSETS.filter((file) => file.endsWith("-poster.jpg")),
];

const MAIN_SCREENSHOT = "docs/screenshot.jpg";
const VIDEO_GUIDES_SCREENSHOT = "docs/video-guides.jpg";

const HINTS = {
  video:
    "Run `npm run video`, then commit the rendered assets and video/manifest.json.",
  mainScreenshot:
    "Regenerate docs/screenshot.jpg, then run `npm run manifest:main-screenshot`.",
  videoGuidesScreenshot:
    "Regenerate docs/video-guides.jpg, then run `npm run manifest:video-guides`.",
};

function hashFile(relativePath) {
  return createHash("sha256")
    .update(readFileSync(path.join(root, relativePath)))
    .digest("hex");
}

function readManifest() {
  if (!existsSync(manifestPath)) return {};
  try {
    return JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Error(`Could not read video/manifest.json: ${error.message}`);
  }
}

function writeManifest(manifest) {
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function hashFiles(files) {
  return Object.fromEntries(files.map((file) => [file, hashFile(file)]));
}

function checkSection(label, section, sources, assets, hint) {
  const issues = [];
  if (!section || typeof section !== "object") {
    return [`${label}: manifest section is missing. ${hint}`];
  }

  const expectedSources = new Set(sources);
  const expectedAssets = new Set(assets);
  const recordedSources = section.sources ?? {};
  const recordedAssets = section.assets ?? {};

  for (const file of sources) {
    if (!(file in recordedSources)) {
      issues.push(`${label}: no manifest hash for ${file}. ${hint}`);
      continue;
    }
    let current;
    try {
      current = hashFile(file);
    } catch {
      issues.push(`${label}: source file is missing: ${file}. ${hint}`);
      continue;
    }
    if (current !== recordedSources[file]) {
      issues.push(`${label}: ${file} changed since the last snapshot. ${hint}`);
    }
  }

  for (const file of Object.keys(recordedSources)) {
    if (!expectedSources.has(file)) {
      issues.push(`${label}: stale manifest entry for ${file}. ${hint}`);
    }
  }

  for (const file of assets) {
    if (!(file in recordedAssets)) {
      issues.push(`${label}: no manifest hash for ${file}. ${hint}`);
      continue;
    }
    let current;
    try {
      current = hashFile(file);
    } catch {
      issues.push(`${label}: generated asset is missing: ${file}. ${hint}`);
      continue;
    }
    if (current !== recordedAssets[file]) {
      issues.push(`${label}: ${file} changed since the last snapshot. ${hint}`);
    }
  }

  for (const file of Object.keys(recordedAssets)) {
    if (!expectedAssets.has(file)) {
      issues.push(`${label}: stale manifest entry for ${file}. ${hint}`);
    }
  }

  return issues;
}

export function checkManifest() {
  const manifest = readManifest();
  return {
    video: checkSection(
      "video",
      manifest.video,
      VIDEO_SOURCES,
      VIDEO_ASSETS,
      HINTS.video,
    ),
    screenshots: {
      main: checkSection(
        "main screenshot",
        manifest.screenshots?.main,
        MAIN_SCREENSHOT_SOURCES,
        [MAIN_SCREENSHOT],
        HINTS.mainScreenshot,
      ),
      videoGuides: checkSection(
        "video-guides screenshot",
        manifest.screenshots?.videoGuides,
        VIDEO_GUIDES_SCREENSHOT_SOURCES,
        [VIDEO_GUIDES_SCREENSHOT],
        HINTS.videoGuidesScreenshot,
      ),
    },
  };
}

export function updateVideoManifest() {
  const manifest = readManifest();
  manifest.video = {
    sources: hashFiles(VIDEO_SOURCES),
    assets: hashFiles(VIDEO_ASSETS),
  };
  writeManifest(manifest);
}

function updateScreenshotSection(key, sources, asset) {
  const manifest = readManifest();
  manifest.screenshots ??= {};
  manifest.screenshots[key] = {
    sources: hashFiles(sources),
    assets: { [asset]: hashFile(asset) },
  };
  writeManifest(manifest);
}

export function updateMainScreenshotManifest() {
  updateScreenshotSection(
    "main",
    MAIN_SCREENSHOT_SOURCES,
    MAIN_SCREENSHOT,
  );
}

export function updateVideoGuidesScreenshotManifest() {
  updateScreenshotSection(
    "videoGuides",
    VIDEO_GUIDES_SCREENSHOT_SOURCES,
    VIDEO_GUIDES_SCREENSHOT,
  );
}

function printIssues(result) {
  const issues = [
    ...result.video,
    ...result.screenshots.main,
    ...result.screenshots.videoGuides,
  ];
  if (issues.length === 0) {
    console.log("✅ Video renders and README screenshots are in sync.");
    return 0;
  }

  console.error("❌ Generated asset drift detected:");
  for (const issue of issues) console.error(`  - ${issue}`);
  return 1;
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const command = process.argv[2] ?? "check";
  if (command === "check") {
    process.exit(printIssues(checkManifest()));
  }
  if (command === "video") {
    updateVideoManifest();
    console.log("✅ Updated video/manifest.json (video section).");
  } else if (command === "main-screenshot") {
    updateMainScreenshotManifest();
    console.log("✅ Updated video/manifest.json (main screenshot).");
  } else if (command === "video-guides-screenshot") {
    updateVideoGuidesScreenshotManifest();
    console.log("✅ Updated video/manifest.json (video-guides screenshot).");
  } else {
    console.error(
      "Usage: node scripts/video-manifest.js [check|video|main-screenshot|video-guides-screenshot]",
    );
    process.exit(2);
  }
}
