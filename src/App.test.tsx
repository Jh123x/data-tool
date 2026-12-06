import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, test, expect, vi } from "vitest";
import App from "./App";

const stubLargeWorker = (posted: unknown[]) => {
  class LargeWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    onmessageerror: (() => void) | null = null;

    postMessage(message: unknown) {
      posted.push(message);
      const request = message as { type?: string; headers?: string[] };
      if (request.type !== "start" && request.type !== "convert") return;

      setTimeout(() => {
        if (request.type === "start") {
          this.onmessage?.({
            data: {
              type: "preview",
              preview: {
                headers: ["name", "plan"],
                rows: [{ name: "Amara", plan: "Pro" }],
                rowCount: 1,
                partial: false,
              },
            },
          } as MessageEvent);

          this.onmessage?.({
            data: {
              type: "done",
              result: {
                kind: "parse",
                headers: ["name", "plan"],
                rowCount: 1,
                preview: [{ name: "Amara", plan: "Pro" }],
                rows: [{ name: "Amara", plan: "Pro" }],
                output: {
                  kind: "blob",
                  blob: new Blob(["name,plan\r\nAmara,Pro"]),
                  mime: "text/csv",
                  extension: "csv",
                  size: 22,
                  text: "name,plan\r\nAmara,Pro",
                },
                streamingToDisk: false,
              },
            },
          } as MessageEvent);
          return;
        }

        this.onmessage?.({
          data: {
            type: "done",
            result: {
              kind: "convert",
              headers: request.headers ?? ["name", "plan"],
              rowCount: 1,
              output: {
                kind: "blob",
                blob: new Blob(["name,plan\r\nAmara,Pro"]),
                mime: "text/csv",
                extension: "csv",
                size: 22,
                text: "name,plan\r\nAmara,Pro",
              },
              streamingToDisk: false,
            },
          },
        } as MessageEvent);
      }, 0);
    }

    terminate() {}
  }

  vi.stubGlobal("Worker", LargeWorker);
};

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

  test("loads a small file through the file picker", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    const file = new File(["name,plan\nAmara,Pro\n"], "people.csv", {
      type: "text/csv",
    });
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    await user.upload(input, file);

    const textarea = (await screen.findByRole("textbox", {
      name: /data input/i,
    })) as HTMLTextAreaElement;
    await waitFor(() => expect(textarea.value).toContain("Amara"));
    expect(await screen.findByText("Amara")).toBeTruthy();
    expect(screen.getByText(/CSV detected/)).toBeTruthy();
  });

  test("streams a large file and exposes the download when the worker finishes", async () => {
    const OriginalWorker = globalThis.Worker;
    const posted: unknown[] = [];
    stubLargeWorker(posted);

    try {
      const user = userEvent.setup();
      const { container } = render(<App />);
      const file = new File([new Uint8Array(9 * 1024 * 1024)], "big.csv", {
        type: "text/csv",
      });
      const input = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;

      await user.upload(input, file);

      expect(await screen.findByText(/streaming mode/i)).toBeTruthy();
      expect(await screen.findAllByText("Amara")).not.toHaveLength(0);

      const download = (await screen.findByRole("button", {
        name: /Download CSV/i,
      })) as HTMLButtonElement;
      await waitFor(() => expect(download.disabled).toBe(false));

      expect(posted[0]).toMatchObject({
        type: "start",
        from: "csv",
        to: "csv",
        retainRows: false,
        outputMode: "auto",
        source: { size: file.size },
      });
      expect(
        (posted[0] as { source?: { file?: File; bytes?: ArrayBuffer } }).source
          ?.file,
      ).toBeDefined();
    } finally {
      vi.stubGlobal("Worker", OriginalWorker);
    }
  });

  test("routes small files through the same worker with retained rows", async () => {
    const OriginalWorker = globalThis.Worker;
    const posted: unknown[] = [];
    stubLargeWorker(posted);

    try {
      const user = userEvent.setup();
      const { container } = render(<App />);
      const file = new File(["name,plan\nAmara,Pro\n"], "people.csv", {
        type: "text/csv",
      });
      const input = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;

      await user.upload(input, file);
      expect(await screen.findByText("Amara")).toBeTruthy();

      const copy = (await screen.findByRole("button", {
        name: /Copy CSV/i,
      })) as HTMLButtonElement;
      await waitFor(() => expect(copy.disabled).toBe(false));

      const request = posted[0] as {
        retainRows?: boolean;
        outputMode?: string;
        source?: { bytes?: ArrayBuffer; file?: File };
      };
      expect(request).toMatchObject({
        type: "start",
        retainRows: true,
        outputMode: "memory",
      });
      expect(request.source?.bytes).toBeInstanceOf(ArrayBuffer);
      expect(request.source?.file).toBeUndefined();
    } finally {
      vi.stubGlobal("Worker", OriginalWorker);
    }
  });

  test("moves a very large paste into streaming mode", async () => {
    const OriginalWorker = globalThis.Worker;
    const posted: unknown[] = [];
    stubLargeWorker(posted);

    try {
      render(<App />);
      const textarea = screen.getByRole("textbox", {
        name: /data input/i,
      }) as HTMLTextAreaElement;

      fireEvent.change(textarea, {
        target: {
          value: `name,plan\nAmara,${"x".repeat(9 * 1024 * 1024)}`,
        },
      });

      expect(await screen.findByText(/streaming mode/i)).toBeTruthy();
      expect(await screen.findAllByText("Amara")).not.toHaveLength(0);
      expect(posted[0]).toMatchObject({
        type: "start",
        from: "csv",
        retainRows: false,
        outputMode: "auto",
      });
    } finally {
      vi.stubGlobal("Worker", OriginalWorker);
    }
  });

  test("changes output format without reparsing and keeps the preview", async () => {
    const OriginalWorker = globalThis.Worker;
    const posted: unknown[] = [];
    stubLargeWorker(posted);

    try {
      const user = userEvent.setup();
      render(<App />);

      await user.click(
        screen.getAllByRole("button", { name: /Load the Customers sample/i })[0],
      );
      expect(await screen.findAllByText("Amara")).not.toHaveLength(0);

      const initialCopy = (await screen.findByRole("button", {
        name: /Copy CSV/i,
      })) as HTMLButtonElement;
      await waitFor(() => expect(initialCopy.disabled).toBe(false));

      const outputFormats = screen.getByRole("group", {
        name: "Output format",
      });
      await user.click(
        within(outputFormats).getByRole("button", { name: /JSON/ }),
      );

      await waitFor(() =>
        expect(
          posted.some(
            (message) => (message as { type?: string }).type === "convert",
          ),
        ).toBe(true),
      );

      expect(
        posted.filter(
          (message) => (message as { type?: string }).type === "start",
        ),
      ).toHaveLength(1);
      expect(screen.getAllByText("Amara").length).toBeGreaterThan(0);
      expect(
        screen.getByRole("button", { name: /Copy JSON/i }),
      ).toBeTruthy();
    } finally {
      vi.stubGlobal("Worker", OriginalWorker);
    }
  });

  test("changes output format on a large file without any parse or convert", async () => {
    const OriginalWorker = globalThis.Worker;
    const posted: unknown[] = [];
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    stubLargeWorker(posted);

    try {
      const user = userEvent.setup();
      const { container } = render(<App />);
      const file = new File([new Uint8Array(9 * 1024 * 1024)], "big.csv", {
        type: "text/csv",
      });
      const input = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;

      await user.upload(input, file);
      expect(await screen.findAllByText("Amara")).not.toHaveLength(0);

      const initialDownload = (await screen.findByRole("button", {
        name: /Download CSV/i,
      })) as HTMLButtonElement;
      await waitFor(() => expect(initialDownload.disabled).toBe(false));

      const outputFormats = screen.getByRole("group", {
        name: "Output format",
      });
      await user.click(
        within(outputFormats).getByRole("button", { name: /JSON/ }),
      );

      expect(
        posted.filter(
          (message) => (message as { type?: string }).type === "start",
        ),
      ).toHaveLength(1);
      expect(
        posted.some(
          (message) => (message as { type?: string }).type === "convert",
        ),
      ).toBe(false);
      expect(screen.getAllByText("Amara").length).toBeGreaterThan(0);

      const download = (await screen.findByRole("button", {
        name: /Download JSON/i,
      })) as HTMLButtonElement;
      await user.click(download);
      await waitFor(() =>
        expect(
          posted.some(
            (message) => (message as { type?: string }).type === "convert",
          ),
        ).toBe(true),
      );

      const convert = posted.find(
        (message) => (message as { type?: string }).type === "convert",
      ) as {
        to?: string;
        headers?: string[];
        rowCount?: number;
        outputMode?: string;
        source?: { size?: number };
      };
      expect(convert).toMatchObject({
        type: "convert",
        to: "json",
        headers: ["name", "plan"],
        rowCount: 1,
        outputMode: "auto",
        source: { size: file.size },
      });
      expect(
        posted.filter(
          (message) => (message as { type?: string }).type === "start",
        ),
      ).toHaveLength(1);
    } finally {
      anchorClick.mockRestore();
      vi.stubGlobal("Worker", OriginalWorker);
    }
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
