import { SupportedLanguage } from "../Components/types";
export interface SampleData {
  key: string;
  label: string;
  caption: string;
  from: SupportedLanguage;
  to: SupportedLanguage;
  value: string;
}

const CUSTOMER_ROWS = [
  {
    id: "CUS-1042",
    name: "Amara Okafor",
    company: "Northwind Labs",
    city: "Lisbon",
    plan: "Pro",
    mrr: 240,
  },
  {
    id: "CUS-1043",
    name: "Kenji Sato",
    company: "Paperplane",
    city: "Osaka",
    plan: "Team",
    mrr: 89,
  },
  {
    id: "CUS-1044",
    name: "Lena Fischer",
    company: "Mono Studio",
    city: "Berlin",
    plan: "Pro",
    mrr: 240,
  },
  {
    id: "CUS-1045",
    name: "Diego Alvarez",
    company: "Fable & Co",
    city: "Mexico City",
    plan: "Free",
    mrr: 0,
  },
  {
    id: "CUS-1046",
    name: "Priya Nair",
    company: "Studio Pi",
    city: "Mumbai",
    plan: "Team",
    mrr: 89,
  },
  {
    id: "CUS-1047",
    name: "Noah Williams",
    company: "Fieldnotes",
    city: "Toronto",
    plan: "Pro",
    mrr: 240,
  },
  {
    id: "CUS-1048",
    name: "Sofia Rossi",
    company: "Lumen",
    city: "Milan",
    plan: "Free",
    mrr: 0,
  },
  {
    id: "CUS-1049",
    name: "Marcus Chen",
    company: "Tidepool",
    city: "Singapore",
    plan: "Pro",
    mrr: 240,
  },
  {
    id: "CUS-1050",
    name: "Aisha Bello",
    company: "Kite & Kin",
    city: "Lagos",
    plan: "Team",
    mrr: 89,
  },
];

const CUSTOMERS_JSON = JSON.stringify(CUSTOMER_ROWS, null, 2);

const INVOICE_ROWS = [
  {
    invoice: "INV-2041",
    customer: "Northwind Labs",
    issued: "2026-11-02",
    due: "2026-11-16",
    amount: 2400,
    status: "Paid",
  },
  {
    invoice: "INV-2042",
    customer: "Paperplane",
    issued: "2026-11-04",
    due: "2026-11-18",
    amount: 890,
    status: "Pending",
  },
  {
    invoice: "INV-2043",
    customer: "Mono Studio",
    issued: "2026-11-08",
    due: "2026-11-22",
    amount: 1750,
    status: "Paid",
  },
  {
    invoice: "INV-2044",
    customer: "Fable & Co",
    issued: "2026-11-10",
    due: "2026-11-24",
    amount: 320,
    status: "Overdue",
  },
  {
    invoice: "INV-2045",
    customer: "Studio Pi",
    issued: "2026-11-12",
    due: "2026-11-26",
    amount: 1200,
    status: "Pending",
  },
  {
    invoice: "INV-2046",
    customer: "Fieldnotes",
    issued: "2026-11-15",
    due: "2026-11-29",
    amount: 640,
    status: "Draft",
  },
];

const INVOICES_CSV = [
  "invoice,customer,issued,due,amount,status",
  ...INVOICE_ROWS.map((row) =>
    [
      row.invoice,
      row.customer,
      row.issued,
      row.due,
      row.amount,
      row.status,
    ].join(","),
  ),
].join("\n");

const TEAM_TSV = [
  "Name\tRole\tTeam\tLocation\tStarted",
  "Amara Okafor\tStaff Engineer\tPlatform\tLisbon\t2024-03-18",
  "Kenji Sato\tProduct Designer\tDesign\tOsaka\t2024-06-02",
  "Lena Fischer\tEngineering Manager\tPlatform\tBerlin\t2024-01-09",
  "Diego Alvarez\tData Analyst\tInsights\tMexico City\t2023-08-21",
  "Priya Nair\tFrontend Engineer\tProduct\tMumbai\t2023-11-30",
  "Noah Williams\tSupport Lead\tSuccess\tToronto\t2024-04-14",
].join("\n");

export const SAMPLES: SampleData[] = [
  {
    key: "customers",
    label: "Customers",
    caption: "JSON · 9 rows",
    from: SupportedLanguage.json,
    to: SupportedLanguage.csv,
    value: CUSTOMERS_JSON,
  },
  {
    key: "invoices",
    label: "Invoices",
    caption: "CSV · 6 rows",
    from: SupportedLanguage.csv,
    to: SupportedLanguage.json,
    value: INVOICES_CSV,
  },
  {
    key: "team",
    label: "Team",
    caption: "TSV · 6 rows",
    from: SupportedLanguage.tsv,
    to: SupportedLanguage.csv,
    value: TEAM_TSV,
  },
];
