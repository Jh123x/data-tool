import type { SampleData } from "../Logic/samples";
import { SAMPLES } from "../Logic/samples";

interface SampleChipsProps {
  onSelect: (sample: SampleData) => void;
  label?: string;
  showMeta?: boolean;
  compact?: boolean;
  activeKey?: string;
}

export const SampleChips = ({
  onSelect,
  label,
  showMeta = false,
  compact = false,
  activeKey,
}: SampleChipsProps) => {
  return (
    <div
      className={`sample-chips${compact ? " sample-chips--compact" : ""}`}
      role="group"
      aria-label={label ?? "Sample data"}
    >
      {label && <span className="sample-chips__label">{label}</span>}
      {SAMPLES.map((sample) => (
        <button
          key={sample.key}
          type="button"
          className={`sample-chip${activeKey === sample.key ? " is-active" : ""}`}
          onClick={() => onSelect(sample)}
          title={`${sample.caption} → ${sample.to.toUpperCase()}`}
          aria-label={`Load the ${sample.label} sample (${sample.caption}, output as ${sample.to.toUpperCase()})`}
        >
          <span
            className={`sample-chip__dot sample-chip__dot--${sample.from}`}
            aria-hidden="true"
          />
          <span className="sample-chip__body">
            <span className="sample-chip__name">{sample.label}</span>
            {showMeta && (
              <span className="sample-chip__meta">{sample.caption}</span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
};

export default SampleChips;
