import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const content = (file) =>
  JSON.parse(fs.readFileSync(path.join(root, "src", "content", file), "utf8"));

const faq = content("faq.json");
const howto = content("howto.json");
const formats = content("formats.json");
const about = content("about.json");
const videos = content("videos.json");

const SITE_URL = "https://data.jh123x.com";
const SITE_NAME = "Data Tool";
const TITLE = "Data Tool — Free JSON, CSV & TSV Converter";
const DESCRIPTION =
  "Convert JSON to CSV, CSV to JSON, or TSV in your browser. Paste or drop data, preview it live, and copy or download — free, private, and no sign-up.";
const OG_IMAGE = `${SITE_URL}/og-image.jpg`;
const DATE_MODIFIED = "2026-12-03";

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      alternateName: "Data Converter",
      description: DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": `${SITE_URL}/#creator` },
    },
    {
      "@type": "Person",
      "@id": `${SITE_URL}/#creator`,
      name: "Jh123x",
      url: "https://github.com/Jh123x",
      sameAs: ["https://github.com/Jh123x", "https://github.com/Jh123x/data-tool"],
    },
    {
      "@type": ["WebApplication", "SoftwareApplication"],
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      alternateName: "Data Converter",
      url: `${SITE_URL}/`,
      description: DESCRIPTION,
      applicationCategory: "UtilitiesApplication",
      applicationSubCategory: "Data conversion",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript for the interactive converter",
      softwareVersion: "0.1.0",
      isAccessibleForFree: true,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      featureList: [
        "JSON to CSV conversion",
        "CSV to JSON conversion",
        "TSV conversion",
        "Automatic input format detection",
        "Live data preview",
        "Copy and download converted data",
        "In-browser processing with no uploads",
      ],
      keywords: [
        "JSON to CSV",
        "CSV to JSON",
        "TSV converter",
        "data converter",
        "in-browser data conversion",
      ],
      screenshot: OG_IMAGE,
      sameAs: ["https://github.com/Jh123x/data-tool"],
      license: "https://github.com/Jh123x/data-tool/blob/main/LICENSE",
      creator: { "@id": `${SITE_URL}/#creator` },
      dateModified: DATE_MODIFIED,
    },
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}/#webpage`,
      url: `${SITE_URL}/`,
      name: TITLE,
      description: DESCRIPTION,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#app` },
      mainEntity: { "@id": `${SITE_URL}/#app` },
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: OG_IMAGE,
        width: 1200,
        height: 630,
      },
      video: videos.map((video) => ({
        "@id": `${SITE_URL}/#video-${video.id}`,
      })),
      inLanguage: "en",
      dateModified: DATE_MODIFIED,
      speakable: {
        "@type": "SpeakableSpecification",
        cssSelector: [
          ".hero__title",
          ".how-it-works .section-heading h2",
          ".faq .section-heading h2",
        ],
      },
    },
    {
      "@type": "HowTo",
      "@id": `${SITE_URL}/#howto`,
      name: howto.title,
      description: howto.description,
      totalTime: howto.totalTime,
      tool: [{ "@type": "HowToTool", name: SITE_NAME }],
      step: howto.steps.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.name,
        text: step.text,
      })),
    },
    {
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#faq`,
      url: `${SITE_URL}/#faq`,
      name: "Data Tool — frequently asked questions",
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
    ...videos.map((video) => ({
      "@type": "VideoObject",
      "@id": `${SITE_URL}/#video-${video.id}`,
      name: video.title,
      description: video.description,
      thumbnailUrl: `${SITE_URL}${video.poster}`,
      uploadDate: video.uploadDate,
      duration: video.duration,
      contentUrl: `${SITE_URL}${video.src}`,
      encodingFormat: "video/mp4",
      width: video.width,
      height: video.height,
      inLanguage: "en",
      isFamilyFriendly: true,
      publisher: { "@id": `${SITE_URL}/#creator` },
    })),
  ],
};

const jsonLdScript = `<script type="application/ld+json">${JSON.stringify(
  jsonLd,
  null,
  2,
).replaceAll("<", "\\u003c")}</script>`;

const fallback = `
  <div class="seo-fallback">
    <header class="seo-fallback__top">
      <span class="seo-fallback__brand">
        <span class="seo-fallback__mark" aria-hidden="true">{ }</span>
        Data Tool
      </span>
      <a class="seo-fallback__link" href="https://github.com/Jh123x/data-tool">GitHub</a>
    </header>

    <main>
      <p class="seo-fallback__eyebrow">Free · private · no sign-up</p>
      <h1>Convert JSON, CSV, and TSV in your browser</h1>
      <p class="seo-fallback__lead">Data Tool is a free online converter for JSON, CSV, and TSV. Paste or drop your data, choose an output format, and copy or download the result.</p>
      <p class="seo-fallback__note">The interactive converter needs JavaScript. You can still read how it works and get answers to common questions below.</p>

      <section aria-labelledby="seo-how-heading">
        <h2 id="seo-how-heading">${escapeHtml(howto.title)}</h2>
        <ol class="seo-fallback__steps">
          ${howto.steps
            .map(
              (step, index) => `
          <li class="seo-fallback__step">
            <span class="seo-fallback__step-number" aria-hidden="true">${index + 1}</span>
            <div>
              <h3>${escapeHtml(step.name)}</h3>
              <p>${escapeHtml(step.text)}</p>
            </div>
          </li>`,
            )
            .join("")}
        </ol>
      </section>

      <section aria-labelledby="seo-faq-heading">
        <h2 id="seo-faq-heading">Frequently asked questions</h2>
        <div class="seo-fallback__faqs">
          ${faq
            .map(
              (item) => `
          <article class="seo-fallback__faq">
            <h3>${escapeHtml(item.question)}</h3>
            <p>${escapeHtml(item.answer)}</p>
          </article>`,
            )
            .join("")}
        </div>
      </section>

      <section aria-labelledby="seo-formats-heading">
        <h2 id="seo-formats-heading">Supported formats</h2>
        <div class="seo-fallback__table-wrap">
          <table class="seo-fallback__table">
            <thead>
            <tr><th scope="col">Format</th><th scope="col">Use it for</th><th scope="col">Converts to</th></tr>
          </thead>
          <tbody>
            ${formats
              .map(
                (row) => `
            <tr><td>${escapeHtml(row.format)}</td><td>${escapeHtml(row.use)}</td><td>${escapeHtml(row.convertsTo)}</td></tr>`,
              )
              .join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="seo-videos-heading">
        <h2 id="seo-videos-heading">Video guides</h2>
        <p>Short, silent walkthroughs of the three conversion paths.</p>
        <div class="seo-fallback__videos">
          ${videos
            .map(
              (video) => `
          <article class="seo-fallback__faq">
            <h3><a href="${SITE_URL}${video.src}">${escapeHtml(video.title)}</a></h3>
            <p>${escapeHtml(video.description)}</p>
            <p><a href="${SITE_URL}${video.src}">Watch the MP4</a> · <a href="${SITE_URL}${video.poster}">View poster</a> · ${escapeHtml(video.durationLabel)} · silent</p>
          </article>`,
            )
            .join("")}
        </div>
      </section>

      <section aria-labelledby="seo-about-heading">
        <h2 id="seo-about-heading">${escapeHtml(about.title)}</h2>
        ${about.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      </section>
    </main>
  </div>`;

export function seoPlugin() {
  return {
    name: "data-tool-seo",
    transformIndexHtml(html) {
      return html
        .replace("<!-- SEO_JSON_LD -->", jsonLdScript)
        .replace("<!-- SEO_FALLBACK -->", fallback);
    },
  };
}
