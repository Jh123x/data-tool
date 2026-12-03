import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { VideoGuidesSection } from "./VideoGuidesSection";

describe("VideoGuidesSection", () => {
  test("renders three accessible walkthroughs with posters and transcripts", () => {
    const { container } = render(<VideoGuidesSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "See each flow in 15 seconds",
      }),
    ).toBeTruthy();
    expect(container.querySelectorAll("video")).toHaveLength(3);
    expect(screen.getAllByText("Transcript & steps")).toHaveLength(3);
    expect(
      screen.getByRole("heading", { level: 3, name: "Convert JSON to CSV" }),
    ).toBeTruthy();
    expect(
      container.querySelector('video[poster="/videos/json-to-csv-poster.jpg"]'),
    ).toBeTruthy();
    expect(
      container.querySelector('source[src="/videos/json-to-csv.mp4"]'),
    ).toBeTruthy();
  });
});
