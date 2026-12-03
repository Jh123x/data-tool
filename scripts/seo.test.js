import { describe, expect, test } from "vitest";
import { seoPlugin } from "./seo.js";

const template = `<!doctype html>
<html>
  <head><!-- SEO_JSON_LD --></head>
  <body><div id="root"><!-- SEO_FALLBACK --></div></body>
</html>`;

const render = () => seoPlugin().transformIndexHtml(template);

describe("seo plugin", () => {
  test("injects parseable WebSite, WebApplication, FAQPage, and HowTo data", () => {
    const html = render();
    const match = html.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    );
    expect(match).not.toBeNull();

    const data = JSON.parse(match[1]);
    const graph = data["@graph"];
    const types = graph.map((node) => node["@type"]);

    expect(types).toContain("WebSite");
    expect(types).toContain("WebPage");
    expect(types).toContain("FAQPage");
    expect(types).toContain("HowTo");
    expect(types.flat()).toContain("WebApplication");

    const faq = graph.find((node) => node["@type"] === "FAQPage");
    expect(faq.mainEntity).toHaveLength(8);
    expect(faq.mainEntity[0].name).toBe("What is Data Tool?");
    expect(faq.mainEntity[1].acceptedAnswer.text).toContain("Paste a JSON array");

    const howto = graph.find((node) => node["@type"] === "HowTo");
    expect(howto.step).toHaveLength(3);
    expect(howto.step[0].name).toBe("Paste or drop your data");

    const videoNodes = graph.filter((node) => node["@type"] === "VideoObject");
    expect(videoNodes).toHaveLength(3);
    expect(videoNodes[0].name).toBe("Convert JSON to CSV");
    expect(videoNodes[0].contentUrl).toContain("/videos/json-to-csv.mp4");
    expect(videoNodes[0].duration).toBe("PT15S");
  });

  test("injects a crawlable fallback with the same questions", () => {
    const html = render();

    expect(html).toContain('class="seo-fallback"');
    expect(html).toContain("How do I convert JSON to CSV?");
    expect(html).toContain("Convert JSON, CSV, and TSV in your browser");
    expect(html).toContain("Supported formats");
    expect(html).toContain("Video guides");
    expect(html).toContain("/videos/json-to-csv.mp4");
    expect(html).not.toContain("SEO_JSON_LD");
    expect(html).not.toContain("SEO_FALLBACK");
  });
});
