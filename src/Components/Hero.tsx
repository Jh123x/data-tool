import type { SampleData } from "../Logic/samples";
import { SampleChips } from "./SampleChips";
import { SparkleIcon } from "./Icons";

interface HeroProps {
  onSelectSample: (sample: SampleData) => void;
  activeSampleKey?: string;
}

const HeroArt = () => (
  <div className="hero-art" aria-hidden="true">
    <div className="hero-art__glow" />

    <div className="mini-card mini-card--json">
      <div className="mini-card__head">
        <span className="mini-card__dots">
          <i />
          <i />
          <i />
        </span>
        <span className="mini-card__file">input.json</span>
      </div>
      <div className="mini-json">
        <div>[</div>
        <div>&nbsp;&nbsp;{"{"}</div>
        <div>
          &nbsp;&nbsp;&nbsp;&nbsp;<span className="tok-key">&quot;name&quot;</span>
          <span className="tok-punct">:</span>{" "}
          <span className="tok-str">&quot;Amara&quot;</span>
          <span className="tok-punct">,</span>
        </div>
        <div>
          &nbsp;&nbsp;&nbsp;&nbsp;<span className="tok-key">&quot;plan&quot;</span>
          <span className="tok-punct">:</span>{" "}
          <span className="tok-str">&quot;Pro&quot;</span>
          <span className="tok-punct">,</span>
        </div>
        <div>
          &nbsp;&nbsp;&nbsp;&nbsp;<span className="tok-key">&quot;mrr&quot;</span>
          <span className="tok-punct">:</span>{" "}
          <span className="tok-num">240</span>
        </div>
        <div>&nbsp;&nbsp;{"}"}</div>
        <div>]</div>
      </div>
    </div>

    <svg className="hero-art__arrow" viewBox="0 0 76 62" fill="none">
      <path
        d="M5 48C16 20 40 10 65 17"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="4 5"
        strokeLinecap="round"
      />
      <path
        d="M57 12l9 5-6 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>

    <div className="mini-card mini-card--table">
      <div className="mini-card__head">
        <span className="mini-card__dots">
          <i />
          <i />
          <i />
        </span>
        <span className="mini-card__file">output.csv</span>
      </div>
      <div className="mini-table">
        <div className="mini-table__row mini-table__row--head">
          <span>Name</span>
          <span>Company</span>
          <span>Plan</span>
        </div>
        <div className="mini-table__row">
          <span>Amara</span>
          <span>Northwind</span>
          <span>Pro</span>
        </div>
        <div className="mini-table__row">
          <span>Kenji</span>
          <span>Paperplane</span>
          <span>Team</span>
        </div>
        <div className="mini-table__row">
          <span>Lena</span>
          <span>Mono</span>
          <span>Pro</span>
        </div>
      </div>
    </div>

    <span className="hero-art__sticker">Auto-detected</span>
    <SparkleIcon className="hero-art__spark hero-art__spark--one" width={18} height={18} />
    <SparkleIcon className="hero-art__spark hero-art__spark--two" width={13} height={13} />
  </div>
);

export const Hero = ({ onSelectSample, activeSampleKey }: HeroProps) => {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__copy">
        <span className="eyebrow">
          <SparkleIcon width={12} height={12} />
          A calmer way to wrangle data
        </span>

        <h1 className="hero__title" id="hero-title">
          Your data,{" "}
          <span className="hero__emphasis">
            just the way
            <svg
              className="hero__squiggle"
              viewBox="0 0 200 10"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 6.5C32 2.5 62 2.5 92 5.5s62 4 106-1"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="hero__title-line">you need it.</span>
        </h1>

        <p className="hero__sub">
          Paste JSON, CSV, or TSV. We&apos;ll spot the format, tidy up the
          edges, and hand it back exactly how you want it — all inside your
          browser.
        </p>

        <div id="samples">
          <SampleChips
            label="Try a sample:"
            onSelect={onSelectSample}
            activeKey={activeSampleKey}
          />
        </div>
      </div>

      <HeroArt />
    </section>
  );
};

export default Hero;
