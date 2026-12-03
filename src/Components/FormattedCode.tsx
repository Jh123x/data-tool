import { lazy, Suspense } from "react";
import type { SupportedLanguage } from "./types";
import { Loading } from "./Loading";
import { CodeIcon, CopyIcon } from "./Icons";

const SyntaxHighlight = lazy(() => import("./SyntaxHighlight/SyntaxHighlight"));

const MAX_CODE_PREVIEW = 200_000;

interface FormattedCodeProps {
  results: string;
  language: SupportedLanguage;
  onCopy: () => void;
}

export const FormattedCode = ({
  results,
  language,
  onCopy,
}: FormattedCodeProps) => {
  const tooLarge = results.length > MAX_CODE_PREVIEW;

  return (
    <section className="formatted-code" aria-label="Formatted output">
      <div className="formatted-code__head">
        <span className="formatted-code__title">
          <CodeIcon width={13} height={13} />
          Formatted {language.toUpperCase()}
        </span>
        <button type="button" className="code-copy" onClick={onCopy}>
          <CopyIcon width={12} height={12} />
          Copy
        </button>
      </div>
      <div className="formatted-code__body">
        {tooLarge ? (
          <p className="formatted-code__note">
            This output is too large to preview. Use Copy or Download instead.
          </p>
        ) : (
          <Suspense fallback={<Loading message="Adding syntax highlighting…" />}>
            <SyntaxHighlight results={results} language={language} />
          </Suspense>
        )}
      </div>
    </section>
  );
};

export default FormattedCode;
