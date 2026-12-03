import { GitHubIcon, LockIcon } from "./Icons";

export const Header = () => {
  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <a className="brand" href="#converter" aria-label="Data Tool — go to converter">
          <span className="brand__mark" aria-hidden="true">
            {"{ }"}
          </span>
          <span className="brand__name">Data Tool</span>
        </a>

        <nav className="site-nav" aria-label="Primary">
          <a className="site-nav__link is-active" href="#converter">
            Converter
          </a>
          <a className="site-nav__link" href="#how-it-works">
            How it works
          </a>
          <a className="site-nav__link" href="#docs">
            Docs
          </a>
          <a className="site-nav__link" href="#faq">
            FAQ
          </a>
          <a className="site-nav__link" href="#about">
            About
          </a>
        </nav>

        <div className="site-header__actions">
          <span className="privacy-pill">
            <LockIcon width={13} height={13} />
            Private by design
          </span>
          <a
            className="icon-link"
            href="https://github.com/Jh123x/data-tool"
            target="_blank"
            rel="noreferrer"
            aria-label="View Data Tool on GitHub"
            title="View Data Tool on GitHub"
          >
            <GitHubIcon width={17} height={17} />
          </a>
        </div>
      </div>
    </header>
  );
};

export default Header;
