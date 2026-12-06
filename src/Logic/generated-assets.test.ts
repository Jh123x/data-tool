import { describe, expect, test } from "vitest";
import { checkManifest } from "../../scripts/video-manifest.js";

const issues = checkManifest();

describe("generated video and README assets", () => {
  test("MP4s and posters match the Remotion source", () => {
    expect(issues.video).toEqual([]);
  });

  test("the main README screenshot matches the UI source", () => {
    expect(issues.screenshots.main).toEqual([]);
  });

  test("the video-guides README screenshot matches the walkthrough content", () => {
    expect(issues.screenshots.videoGuides).toEqual([]);
  });
});
