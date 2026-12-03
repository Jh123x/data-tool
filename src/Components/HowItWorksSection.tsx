import howto from "../content/howto.json";
import formats from "../content/formats.json";

export const HowItWorksSection = () => {
  return (
    <section
      id="how-it-works"
      className="info-section how-it-works"
      aria-labelledby="how-it-works-title"
    >
      <div className="section-heading">
        <span className="eyebrow">How it works</span>
        <h2 id="how-it-works-title">{howto.title}</h2>
        <p>
          Three steps, no settings to learn. Auto-detect chooses the input
          format; you choose the output.
        </p>
      </div>

      <ol className="steps">
        {howto.steps.map((step, index) => (
          <li className="step-card" key={step.name}>
            <span className="step-card__number" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3>{step.name}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>

      <div className="formats" id="formats">
        <div className="formats__head">
          <h3>Supported formats at a glance</h3>
          <p>Every format converts to the other two, entirely in your browser.</p>
        </div>
        <div className="formats__table-wrap">
          <table className="formats__table">
            <caption className="visually-hidden">
              Supported data formats and what they convert to
            </caption>
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col">Use it for</th>
                <th scope="col">Converts to</th>
              </tr>
            </thead>
            <tbody>
              {formats.map((row) => (
                <tr key={row.format}>
                  <th scope="row">
                    <span
                      className={`formats__badge formats__badge--${row.format.toLowerCase()}`}
                    >
                      {row.format}
                    </span>
                  </th>
                  <td>{row.use}</td>
                  <td>{row.convertsTo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

export default HowItWorksSection;
