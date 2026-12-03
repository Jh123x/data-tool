import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { HowItWorksSection } from "./HowItWorksSection";

describe("HowItWorksSection", () => {
  test("renders the three steps and supported formats", () => {
    const { container } = render(<HowItWorksSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "How to convert JSON, CSV, or TSV",
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Paste or drop your data")).toBeTruthy();
    expect(screen.getByText("Choose the output format")).toBeTruthy();
    expect(screen.getByText("Copy or download the result")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByText("API responses and nested records")).toBeTruthy();
    expect(container.querySelector("#formats")).toBeTruthy();
  });
});
