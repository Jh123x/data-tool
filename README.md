# Data Tool

A friendly, private converter for JSON, CSV, and TSV. Paste or drop your data, watch the preview update live, then copy or download it in the format you need.

![Data Tool](./docs/screenshot.jpg)

## Features

- Paste, drop, or upload JSON / CSV / TSV files
- Auto-detect the input format, with a manual override
- Live table preview with pagination, page sizes, and row/column counts
- Copy or download the converted output in one click
- Formatted, syntax-highlighted view of the result
- One streaming parser for typed, pasted, and uploaded data, accelerated by a
  WebAssembly SIMD structural scanner with a JavaScript fallback
- Large-file mode: files over 8 MB keep a bounded preview and stream output to
  disk, so 1 GB+ inputs never become one giant string or a full in-memory row set
- Changing the output format keeps the preview without reparsing: small inputs
  re-serialise retained rows, large inputs convert from disk when you download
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
npm run eval:optimizations  # gated optimization study (200 MB fixtures)
```

See [docs/performance.md](./docs/performance.md) for the unified streaming and
SIMD architecture, measured results, and reproduction steps. See
[docs/optimization-evaluation.md](./docs/optimization-evaluation.md) for the
byte-level / parallel / direct-save / profiling evaluation.

The UI is built with React and Ant Design. Conversion runs in Web Workers using the shared streaming pipeline in `src/Logic/streaming/`, including the SIMD scanner and the JavaScript fallback.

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
