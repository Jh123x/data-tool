import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { FaqSection } from "./FaqSection";

describe("FaqSection", () => {
  test("renders the answer-engine questions and source link", () => {
    render(<FaqSection />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Data conversion questions, answered",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "How do I convert JSON to CSV?",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Is my data uploaded to a server?",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "What is Data Tool?",
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(8);
    expect(
      screen.getByRole("link", { name: /View the source/ }).getAttribute("href"),
    ).toBe("https://github.com/Jh123x/data-tool");
  });
});
