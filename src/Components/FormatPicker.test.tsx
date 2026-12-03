import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { FormatPicker } from "./FormatPicker";
import { SupportedLanguage } from "./types";

describe("FormatPicker", () => {
  test("renders all formats and marks the active one", () => {
    render(
      <FormatPicker value={SupportedLanguage.json} onChange={() => {}} />,
    );

    const group = screen.getByRole("group", { name: "Output format" });
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: /JSON/ }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: /CSV/ }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(group).toBeTruthy();
  });

  test("calls onChange with the selected language", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <FormatPicker value={SupportedLanguage.json} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: /TSV/ }));

    expect(onChange).toHaveBeenCalledWith(SupportedLanguage.tsv);
  });
});
