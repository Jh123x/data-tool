import { SupportedLanguage } from "../../../Components/types";

const MIME_BY_LANGUAGE: Record<SupportedLanguage, string> = {
  [SupportedLanguage.json]: "application/json",
  [SupportedLanguage.csv]: "text/csv",
  [SupportedLanguage.tsv]: "text/tab-separated-values",
};

export const mimeFor = (language: SupportedLanguage): string =>
  MIME_BY_LANGUAGE[language];
