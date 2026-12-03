import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, test, expect, vi } from "vitest";
import App from "./App";

describe("App", () => {
  test("renders the friendly converter shell", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", { name: /your data, just the way/i }),
    ).toBeTruthy();
    expect(screen.getByText("Paste your data")).toBeTruthy();
    expect(screen.getByText("Choose your output")).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: /Load the Customers sample/i }),
    ).toHaveLength(2);
  });

  test("loads a sample, previews it, and exposes the copy action", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
    );

    const input = screen.getByRole("textbox", {
      name: /data input/i,
    }) as HTMLTextAreaElement;
    expect(input.value).toContain('"CUS-1042"');

    expect(await screen.findByText("Amara Okafor")).toBeTruthy();
    expect(screen.getAllByText("Pro").length).toBeGreaterThan(0);

    const copyButton = screen.getByRole("button", { name: /Copy CSV/i });
    await waitFor(() => expect((copyButton as HTMLButtonElement).disabled).toBe(false));
  });

  test("can switch off auto-detect and pick a manual input format", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
    );
    expect(screen.getByText(/JSON detected/)).toBeTruthy();

    const autoSwitch = screen.getByRole("switch", {
      name: /auto-detect input format/i,
    });
    expect(autoSwitch.getAttribute("aria-checked")).toBe("true");

    await user.click(autoSwitch);
    expect(autoSwitch.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/JSON selected/)).toBeTruthy();

    const inputFormats = screen.getByRole("group", { name: "Input format" });
    await user.click(within(inputFormats).getByRole("button", { name: /CSV/ }));

    expect(screen.getByText(/CSV selected/)).toBeTruthy();
  });

  test("changes the output format and updates the primary action", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
    );
    expect(await screen.findByText("Amara Okafor")).toBeTruthy();

    const outputFormats = screen.getByRole("group", { name: "Output format" });
    await user.click(within(outputFormats).getByRole("button", { name: /JSON/ }));

    expect(
      await screen.findByRole("button", { name: /Copy JSON/i }),
    ).toBeTruthy();
  });

  test("falls back to main-thread parsing when workers are unavailable", async () => {
    const OriginalWorker = globalThis.Worker;
    vi.stubGlobal(
      "Worker",
      class {
        constructor() {
          throw new Error("Workers are blocked in this test");
        }
      },
    );

    try {
      const user = userEvent.setup();
      render(<App />);
      await user.click(
        screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
      );
      expect(await screen.findByText("Amara Okafor")).toBeTruthy();
    } finally {
      vi.stubGlobal("Worker", OriginalWorker);
    }
  });

  test("copies the formatted output to the clipboard", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<App />);

    await user.click(
      screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
    );
    expect(await screen.findByText("Amara Okafor")).toBeTruthy();

    const copyButton = (await screen.findByRole("button", {
      name: /Copy CSV/i,
    })) as HTMLButtonElement;
    await waitFor(() => expect(copyButton.disabled).toBe(false));

    await user.click(copyButton);

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain("CUS-1042,Amara Okafor");
  });
});
