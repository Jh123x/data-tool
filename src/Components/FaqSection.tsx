import faqData from "../content/faq.json";

interface FaqLink {
  label: string;
  href: string;
}

interface FaqItem {
  slug: string;
  question: string;
  answer: string;
  link?: FaqLink;
}

const faq = faqData as FaqItem[];

export const FaqSection = () => {
  return (
    <section id="faq" className="info-section faq" aria-labelledby="faq-title">
      <div className="section-heading">
        <span className="eyebrow">Answers</span>
        <h2 id="faq-title">Data conversion questions, answered</h2>
        <p>
          Quick answers about formats, privacy, and what happens to your data.
        </p>
      </div>

      <div className="faq__grid">
        {faq.map((item) => (
          <article className="faq-card" id={`faq-${item.slug}`} key={item.slug}>
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
            {item.link &&
              (item.link.href.startsWith("http") ? (
                <a
                  className="faq-card__link"
                  href={item.link.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.link.label} ↗
                </a>
              ) : (
                <a className="faq-card__link" href={item.link.href}>
                  {item.link.label} →
                </a>
              ))}
          </article>
        ))}
      </div>
    </section>
  );
};

export default FaqSection;
