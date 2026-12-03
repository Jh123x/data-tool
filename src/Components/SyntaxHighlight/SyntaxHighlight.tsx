import { highlightElement } from "@speed-highlight/core";
import { useEffect, useState } from "react";
import { convertToShjLang } from "../../Logic/converter";
import type { SupportedLanguage } from "../types";
import "./syntax-theme.css";

interface SyntaxHighlightProps {
  results: string;
  language: SupportedLanguage;
}

const SyntaxHighlight = ({ results, language }: SyntaxHighlightProps) => {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    if (!results || typeof document === "undefined") {
      setHtml(null);
      return;
    }

    let cancelled = false;
    setHtml(null);

    const run = async () => {
      const container = document.createElement("div");
      container.textContent = results;
      try {
        await highlightElement(container, convertToShjLang(language), {
          block: true,
        });
        if (!cancelled) setHtml(container.innerHTML);
      } catch {
        if (!cancelled) setHtml(null);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [language, results]);

  if (html !== null) {
    return (
      <div
        className="code-highlight"
        // The highlighter escapes the source before inserting markup.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return <div className="code-highlight">{results}</div>;
};

export default SyntaxHighlight;
