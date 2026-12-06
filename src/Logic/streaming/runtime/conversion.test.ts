import { describe, expect, test } from "vitest";
import { SupportedLanguage } from "../../../Components/types";
import { getSourceProfile } from "../source";
import { createStreamingJobState } from "./job";
import { planConversion } from "./conversion";

const smallJob = () => ({
  ...createStreamingJobState(),
  status: "done" as const,
  rows: [{ name: "Amara", plan: "Pro" }],
  preview: {
    headers: ["name", "plan"],
    rows: [{ name: "Amara", plan: "Pro" }],
    rowCount: 1,
    partial: false,
  },
  profile: getSourceProfile(0),
});

describe("planConversion", () => {
  test("re-serialises retained rows for small sources", () => {
    const plan = planConversion(smallJob(), SupportedLanguage.csv);
    expect(plan.error).toBeNull();
    expect(plan.request).toMatchObject({
      type: "convert",
      to: "csv",
      headers: ["name", "plan"],
      rowCount: 1,
      outputMode: "memory",
      rows: [{ name: "Amara", plan: "Pro" }],
    });
  });

  test("streams from the source for large sources", () => {
    const file = new File(["name,plan"], "input.csv", { type: "text/csv" });
    const job = {
      ...createStreamingJobState(),
      status: "done" as const,
      preview: {
        headers: ["name", "plan"],
        rows: [],
        rowCount: 2,
        partial: false,
      },
      profile: getSourceProfile(file.size + 8 * 1024 * 1024),
      sourceFile: file,
      from: SupportedLanguage.csv,
    };
    const plan = planConversion(job, SupportedLanguage.json);
    expect(plan.error).toBeNull();
    expect(plan.request).toMatchObject({
      type: "convert",
      to: "json",
      headers: ["name", "plan"],
      rowCount: 2,
      outputMode: "auto",
      from: "csv",
      source: { size: file.size },
    });
  });

  test("fails instead of converting a preview when the source is gone", () => {
    const job = {
      ...smallJob(),
      profile: getSourceProfile(9 * 1024 * 1024),
      sourceFile: null,
    };
    const plan = planConversion(job, SupportedLanguage.json);
    expect(plan.request).toBeNull();
    expect(plan.error).toMatch(/original file is no longer available/i);
  });
});
