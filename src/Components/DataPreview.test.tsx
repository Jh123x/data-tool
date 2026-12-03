import { render, screen } from "@testing-library/react";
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
