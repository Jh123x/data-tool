import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { DataPreview } from "./DataPreview";
import { SupportedLanguage } from "./types";

const rows = [
  {
    id: "CUS-1042",
    name: "Amara Okafor",
    company: "Northwind Labs",
    city: "",
    plan: "Pro",
    mrr: 240,
    note: "",
  },
  {
    id: "CUS-1043",
    name: "Kenji Sato",
    company: "Paperplane",
    city: "Osaka",
    plan: "Team",
    mrr: 89,
    note: "priority",
  },
];

describe("DataPreview", () => {
  test("renders formatted headers, values, pills and counts", () => {
    render(<DataPreview data={rows} format={SupportedLanguage.csv} />);

    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Id" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Company" })).toBeTruthy();
    expect(screen.getByText("Amara Okafor")).toBeTruthy();
    expect(screen.getByText("Pro")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText(/\+1 more/)).toBeTruthy();
    expect(screen.getByText(/Showing/)).toBeTruthy();
    expect(screen.getByText("CSV · UTF-8")).toBeTruthy();
  });

  test("paginates rows with first, previous, next, and last controls", async () => {
    const user = userEvent.setup();
    const longRows = Array.from({ length: 12 }, (_, index) => ({
      id: `CUS-${index}`,
      name: `Person ${index}`,
    }));
    render(<DataPreview data={longRows} format={SupportedLanguage.csv} />);

    expect(screen.getByText("Person 0")).toBeTruthy();
    expect(screen.queryByText("Person 5")).toBeNull();
    expect(screen.getByText(/Page/).textContent).toContain("1");
    expect(screen.getByText(/Showing/).textContent).toContain("1–5");
    expect(screen.getByText(/Showing/).textContent).toContain("12");

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Person 5")).toBeTruthy();
    expect(screen.queryByText("Person 0")).toBeNull();
    expect(screen.getByText(/Page/).textContent).toContain("2");

    await user.click(screen.getByRole("button", { name: "Last page" }));
    expect(screen.getByText("Person 11")).toBeTruthy();
    expect(screen.getByText(/Page/).textContent).toContain("3");

    await user.click(screen.getByRole("button", { name: "First page" }));
    expect(screen.getByText("Person 0")).toBeTruthy();
    expect(screen.getByText(/Page/).textContent).toContain("1");

    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(screen.getByText("Person 0")).toBeTruthy();
  });

  test("changes the page size and resets to the first page", async () => {
    const user = userEvent.setup();
    const longRows = Array.from({ length: 12 }, (_, index) => ({
      id: `CUS-${index}`,
      name: `Person ${index}`,
    }));
    render(<DataPreview data={longRows} format={SupportedLanguage.json} />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Rows per page" }),
      "10",
    );

    expect(screen.getByText("Person 9")).toBeTruthy();
    expect(screen.queryByText("Person 10")).toBeNull();
    expect(screen.getByText(/Showing/).textContent).toContain("1–10");
    expect(screen.getByText(/Page/).textContent).toContain("1");
  });

  test("truncates enormous cell values", () => {
    const long = "x".repeat(2_000);
    const { container } = render(
      <DataPreview data={[{ name: long }]} format={SupportedLanguage.csv} />,
    );

    const cell = container.querySelector(".preview-table td");
    expect(cell?.textContent).toHaveLength(501);
    expect(cell?.textContent?.endsWith("…")).toBe(true);
  });

  test("limits the preview to five rows", () => {
    const longRows = Array.from({ length: 8 }, (_, index) => ({
      id: `CUS-${index}`,
      name: `Person ${index}`,
    }));
    render(<DataPreview data={longRows} format={SupportedLanguage.json} />);

    expect(screen.queryByText("Person 5")).toBeNull();
    expect(screen.getByText("Person 4")).toBeTruthy();
    expect(screen.getByText(/Showing/).textContent).toContain("5");
    expect(screen.getByText(/Showing/).textContent).toContain("8");
  });
});
