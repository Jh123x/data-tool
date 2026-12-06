export type TableColumnKind =
  | "id"
  | "name"
  | "company"
  | "place"
  | "pill"
  | "number"
  | "text"
  | "wide";

export interface TableColumn {
  key: string;
  label: string;
  width: string;
  kind?: TableColumnKind;
}

export interface FlowCaption {
  from: number;
  to: number;
  title: string;
  detail: string;
}

export interface FlowConfig {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  inputFile: string;
  inputFormat: "json" | "csv" | "tsv";
  defaultOutput: "json" | "csv" | "tsv";
  outputFormat: "json" | "csv" | "tsv";
  outputView: "table" | "json";
  inputLines: string[];
  jsonLines?: string[];
  columns?: TableColumn[];
  rows?: Record<string, string | number>[];
  totalRows?: number;
  totalColumns?: number;
  action: "copy" | "download";
  actionLabel: string;
  successLabel: string;
  toastTitle: string;
  toastDetail: string;
  captions: FlowCaption[];
}

const customerColumns: TableColumn[] = [
  { key: "id", label: "ID", width: "12%", kind: "id" },
  { key: "name", label: "NAME", width: "24%", kind: "name" },
  { key: "company", label: "COMPANY", width: "24%", kind: "company" },
  { key: "city", label: "CITY", width: "16%", kind: "place" },
  { key: "plan", label: "PLAN", width: "12%", kind: "pill" },
  { key: "mrr", label: "MRR", width: "12%", kind: "number" },
];

const customerRows = [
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
];

const teamColumns: TableColumn[] = [
  { key: "name", label: "NAME", width: "22%", kind: "name" },
  { key: "role", label: "ROLE", width: "26%", kind: "wide" },
  { key: "team", label: "TEAM", width: "18%", kind: "pill" },
  { key: "location", label: "LOCATION", width: "20%", kind: "place" },
  { key: "started", label: "STARTED", width: "14%", kind: "text" },
];

const teamRows = [
  {
    name: "Amara Okafor",
    role: "Staff Engineer",
    team: "Platform",
    location: "Lisbon",
    started: "2024-03-18",
  },
  {
    name: "Kenji Sato",
    role: "Product Designer",
    team: "Design",
    location: "Osaka",
    started: "2024-06-02",
  },
  {
    name: "Lena Fischer",
    role: "Engineering Manager",
    team: "Platform",
    location: "Berlin",
    started: "2024-01-09",
  },
  {
    name: "Diego Alvarez",
    role: "Data Analyst",
    team: "Insights",
    location: "Mexico City",
    started: "2023-08-21",
  },
  {
    name: "Priya Nair",
    role: "Frontend Engineer",
    team: "Product",
    location: "Mumbai",
    started: "2023-11-30",
  },
];

const invoiceColumns: TableColumn[] = [
  { key: "invoice", label: "INVOICE", width: "14%", kind: "id" },
  { key: "customer", label: "CUSTOMER", width: "23%", kind: "name" },
  { key: "issued", label: "ISSUED", width: "14%", kind: "text" },
  { key: "due", label: "DUE", width: "14%", kind: "text" },
  { key: "amount", label: "AMOUNT", width: "16%", kind: "number" },
  { key: "status", label: "STATUS", width: "19%", kind: "pill" },
];

const invoiceRows = [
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

const customerJsonLines = [
  "[",
  "  {",
  '    "id": "CUS-1042",',
  '    "name": "Amara Okafor",',
  '    "company": "Northwind Labs",',
  '    "city": "Lisbon",',
  '    "plan": "Pro",',
  '    "mrr": 240',
  "  },",
  "  {",
  '    "id": "CUS-1043",',
  '    "name": "Kenji Sato",',
  '    "company": "Paperplane",',
  '    "city": "Osaka",',
  '    "plan": "Team",',
  '    "mrr": 89',
  "  }",
  "]",
];

const invoicesCsvLines = [
  "invoice,customer,issued,due,amount,status",
  "INV-2041,Northwind Labs,2026-11-02,2026-11-16,2400,Paid",
  "INV-2042,Paperplane,2026-11-04,2026-11-18,890,Pending",
  "INV-2043,Mono Studio,2026-11-08,2026-11-22,1750,Paid",
  "INV-2044,Fable & Co,2026-11-10,2026-11-24,320,Overdue",
  "INV-2045,Studio Pi,2026-11-12,2026-11-26,1200,Pending",
  "INV-2046,Fieldnotes,2026-11-15,2026-11-29,640,Draft",
];

const invoicesJsonLines = [
  "[",
  "  {",
  '    "invoice": "INV-2041",',
  '    "customer": "Northwind Labs",',
  '    "issued": "2026-11-02",',
  '    "due": "2026-11-16",',
  '    "amount": 2400,',
  '    "status": "Paid"',
  "  },",
  "  {",
  '    "invoice": "INV-2042",',
  '    "customer": "Paperplane",',
  '    "issued": "2026-11-04",',
  '    "due": "2026-11-18",',
  '    "amount": 890,',
  '    "status": "Pending"',
  "  }",
  "]",
];

const teamTsvLines = [
  "Name\tRole\tTeam\tLocation\tStarted",
  "Amara Okafor\tStaff Engineer\tPlatform\tLisbon\t2024-03-18",
  "Kenji Sato\tProduct Designer\tDesign\tOsaka\t2024-06-02",
  "Lena Fischer\tEngineering Manager\tPlatform\tBerlin\t2024-01-09",
  "Diego Alvarez\tData Analyst\tInsights\tMexico City\t2023-08-21",
  "Priya Nair\tFrontend Engineer\tProduct\tMumbai\t2023-11-30",
  "Noah Williams\tSupport Lead\tSuccess\tToronto\t2024-04-14",
];

const captions = (
  target: string,
  previewDetail: string,
  action: string,
  outputDetail = `Switch to ${target}. The preview stays put.`,
): FlowCaption[] => [
  {
    from: 0,
    to: 75,
    title: "Paste or drop your data",
    detail: "Auto-detect identifies JSON, CSV, or TSV.",
  },
  {
    from: 75,
    to: 145,
    title: "Check the live preview",
    detail: previewDetail,
  },
  {
    from: 145,
    to: 235,
    title: "Choose your output",
    detail: outputDetail,
  },
  {
    from: 235,
    to: 305,
    title: action,
    detail: "One click to take the result with you.",
  },
  {
    from: 305,
    to: 380,
    title: "Done in seconds",
    detail: "Free, private, and no account.",
  },
  {
    from: 380,
    to: 450,
    title: "Try it now",
    detail: "data.jh123x.com",
  },
];

export const FLOWS: FlowConfig[] = [
  {
    id: "json-to-csv",
    index: "01",
    title: "JSON → CSV",
    subtitle: "Turn an API-style JSON array into a spreadsheet-ready table.",
    inputFile: "customers.json",
    inputFormat: "json",
    defaultOutput: "json",
    outputFormat: "csv",
    outputView: "table",
    inputLines: customerJsonLines,
    columns: customerColumns,
    rows: customerRows,
    totalRows: 9,
    totalColumns: 6,
    action: "copy",
    actionLabel: "Copy CSV",
    successLabel: "Copied",
    toastTitle: "Copied as CSV",
    toastDetail: "The table is on your clipboard.",
    captions: captions("CSV", "Rows and columns update as you type.", "Copy the result"),
  },
  {
    id: "csv-to-json",
    index: "02",
    title: "CSV → JSON",
    subtitle: "Take a CSV export and hand clean, formatted JSON to your app.",
    inputFile: "invoices.csv",
    inputFormat: "csv",
    defaultOutput: "csv",
    outputFormat: "json",
    outputView: "json",
    inputLines: invoicesCsvLines,
    jsonLines: invoicesJsonLines,
    columns: invoiceColumns,
    rows: invoiceRows,
    totalRows: 6,
    totalColumns: 6,
    action: "copy",
    actionLabel: "Copy JSON",
    successLabel: "Copied",
    toastTitle: "Copied as JSON",
    toastDetail: "Formatted JSON is on your clipboard.",
    captions: captions(
      "JSON",
      "The table is ready to inspect.",
      "Copy the result",
      "Switch to JSON and open Formatted view.",
    ),
  },
  {
    id: "tsv-to-csv",
    index: "03",
    title: "TSV → CSV",
    subtitle: "Convert tab-separated exports into a portable CSV file.",
    inputFile: "team.tsv",
    inputFormat: "tsv",
    defaultOutput: "json",
    outputFormat: "csv",
    outputView: "table",
    inputLines: teamTsvLines,
    columns: teamColumns,
    rows: teamRows,
    totalRows: 6,
    totalColumns: 5,
    action: "download",
    actionLabel: "Download CSV",
    successLabel: "Downloaded",
    toastTitle: "CSV downloaded",
    toastDetail: "Saved as data-tool-output.csv.",
    captions: captions("CSV", "Check every row before exporting.", "Download the result"),
  },
];
