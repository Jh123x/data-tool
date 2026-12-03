import { CodeIcon, HeartIcon, LockIcon, SparkleIcon } from "./Icons";

export const TrustStrip = () => (
  <div className="trust">
    <div className="trust__items">
      <span className="trust__item">
        <LockIcon width={13} height={13} />
        Everything runs locally
      </span>
      <span className="trust__item">
        <HeartIcon width={13} height={13} />
        Free, no account
      </span>
      <span className="trust__item">
        <CodeIcon width={13} height={13} />
        Open source
      </span>
    </div>
    <div className="trust__right">
      <span>
        Paste with <kbd>⌘V</kbd>
      </span>
      <span className="trust__sep">·</span>
      <span>
        <SparkleIcon width={11} height={11} /> Updates as you type
      </span>
    </div>
  </div>
);

export default TrustStrip;
