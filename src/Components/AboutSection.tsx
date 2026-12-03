import about from "../content/about.json";

export const AboutSection = () => {
  return (
    <section
      id="about"
      className="info-section about"
      aria-labelledby="about-title"
    >
      <div className="about__copy">
        <span className="eyebrow">About Data Tool</span>
        <h2 id="about-title">{about.title}</h2>
        {about.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <p className="about__source">
          Built with React and Ant Design.{" "}
          <a
            href="https://github.com/Jh123x/data-tool"
            target="_blank"
            rel="noreferrer"
          >
            View the source on GitHub ↗
          </a>
        </p>
      </div>

      <div className="about__facts">
        {about.facts.map((fact) => (
          <div className="fact" key={fact.label}>
            <strong>{fact.label}</strong>
            <span>{fact.detail}</span>
          </div>
        ))}
      </div>
    </section>
  );
};

export default AboutSection;
