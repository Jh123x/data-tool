import { ALL_DATA } from "../Logic/resolver";
import type { SupportedLanguage } from "./types";
import { TableIcon } from "./Icons";

interface FormatPickerProps {
  value: SupportedLanguage;
  onChange: (language: SupportedLanguage) => void;
  size?: "sm" | "md";
  label?: string;
}

const FormatGlyph = ({ language }: { language: SupportedLanguage }) => {
  if (language === "json") {
    return (
      <span className="format-glyph format-glyph--json" aria-hidden="true">
        {"{ }"}
      </span>
    );
  }

  return (
    <span
      className={`format-glyph format-glyph--${language}`}
      aria-hidden="true"
    >
      <TableIcon width={12} height={12} />
    </span>
  );
};

export const FormatPicker = ({
  value,
  onChange,
  size = "md",
  label = "Output format",
}: FormatPickerProps) => {
  return (
    <div
      className={`format-switch format-switch--${size}`}
      role="group"
      aria-label={label}
    >
      {ALL_DATA.map(({ language }) => {
        const active = value === language;
        return (
          <button
            key={language}
            type="button"
            className={`format-switch__button${active ? " is-active" : ""}`}
            aria-pressed={active}
            onClick={() => onChange(language)}
          >
            <FormatGlyph language={language} />
            <span>{language.toUpperCase()}</span>
            {active && (
              <span className="format-switch__dot" aria-hidden="true">
                <svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default FormatPicker;
