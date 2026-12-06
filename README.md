# Data Tool

A friendly, private converter for JSON, CSV, and TSV. Paste or drop your data, watch the preview update live, then copy or download it in the format you need.

![Data Tool](./docs/screenshot.jpg)

## Features

- Paste, drop, or upload JSON / CSV / TSV files
- Auto-detect the input format, with a manual override
- Live table preview with pagination, page sizes, and row/column counts
- Copy or download the converted output in one click
- Formatted, syntax-highlighted view of the result
- Streaming large-file mode: files over 8 MB are parsed and converted in a
  Web Worker, with a bounded preview and output written to disk, so 1 GB+
  inputs never become one giant string or a full in-memory row set
- Three sample datasets to try without your own data
- Three 15-second Remotion walkthroughs in the documentation section
- Runs entirely in your browser — no uploads, no account

## Supported Types

- JSON
- CSV
- TSV

## Development

```bash
npm install
npm run dev     # start Vite
npm test        # run the test suite
npm run build   # production build
npm run bench:large  # 1 GB streaming benchmark (BENCH_SIZE_MB / BENCH_FORMAT)
```

See [docs/performance.md](./docs/performance.md) for the large-file architecture
and measured results.

The UI is built with React and Ant Design. Conversion runs in Web Workers, and formatting logic lives in `src/Logic/`.

## Video documentation

Three 15-second Remotion walkthroughs cover the JSON → CSV, CSV → JSON, and TSV → CSV flows. They appear in the page's Documentation section with posters, native controls, and text transcripts.

![Video guides](./docs/video-guides.jpg)

```bash
npm run video   # renders the three compositions to public/videos/
```

## SEO & Answer Engines

- Static metadata: canonical URL, Open Graph/Twitter cards, and a 1200×630 social image
- Generated JSON-LD for `WebSite`, `WebApplication`, `WebPage`, `FAQPage`, and `HowTo`
- Visible FAQ, how-to, format, and about content for answer engines — shared with the schema source in `src/content/`
- A no-JavaScript fallback with the same content, injected at build time by `scripts/seo.js`
- `robots.txt` welcomes major AI crawlers, and `sitemap.xml` points to the canonical page
- `llms.txt` provides a concise, link-rich summary for AI answer engines
- `VideoObject` structured data and a video sitemap cover the three walkthroughs

## Future Roadmap

- [ ] Auto product video generation.
- [ ] Sharable links, by hash.
