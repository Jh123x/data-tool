# Streaming and SIMD performance

Data Tool used to have two data paths: a small-input path built on papaparse /
`JSON.parse`, and a separate large-file path. Large uploads were rejected above
10 MB, and lifting that cap would have materialised the whole file as one string,
rendered it in a controlled textarea, and built the entire row set in memory.

The app now has **one streaming parser for every source**. The difference between
a small and a large input is only a retention/destination policy:

| Source | Transport | Rows kept | Output |
| --- | --- | --- | --- |
| Typed or pasted text | `File` bytes transferred to the worker | Every row (small) | In-memory Blob |
| Uploaded file up to 8 MB | `File` bytes transferred to the worker | Every row | In-memory Blob |
| Uploaded file over 8 MB | `File` handle; bytes stream from disk | First 200 rows / 8 MB | OPFS, downloaded from disk |

Both policies run the same incremental CSV/TSV parser, the same JSON array
splitter, the same header normalisation, and the same serialisers. The policy
itself is a single `SourceProfile` (`retainRows`, `streamOutput`) computed in
`src/Logic/streaming/source.ts` and stored on the job, so there is no separate
large/small parser path to debug.

## Architecture

```
src/Logic/streaming/
  core/          byte decoding, headers, serialisers, shared types
  parsers/       incremental delimited and JSON-array parsers
  simd/          WebAssembly SIMD structural scanner + JS fallback
  runtime/       pipeline, output sinks, worker protocol, job model
  source.ts      format detection and the large-source threshold
  streamingWorker.ts
  benchmarks/
src/Worker/streaming.ts
```

1. **Input**: all sources become a `File`. For small sources the main thread
   transfers the bytes to the worker; for large sources only the file handle is
   cloned and the worker reads `File.stream()`.
2. **Parse**: a chunked CSV/TSV state machine handles quotes, escaped quotes,
   CRLF, BOM, blank lines, duplicate headers, and multi-chunk fields. The JSON
   splitter emits one top-level array element at a time, then `JSON.parse` runs
   on just that element.
3. **SIMD**: a WebAssembly module compares 16 bytes at a time with `i8x16` and
   writes the offsets of structural bytes (quotes, delimiters, brackets,
   whitespace) into a position table. CSV/TSV use one mode; JSON uses a unified
   set and filters positions by parser state. If a chunk contains non-ASCII
   bytes, the scanner stops and the parser finishes that chunk with its
   character-indexed fallback, keeping UTF-16 indices correct. If WebAssembly or
   SIMD is unavailable, the whole scanner is skipped.
4. **Retention**: small sources keep every row for pagination; large sources
   keep a bounded preview (200 rows / 8 MB) while counting all rows.
5. **Convert**: CSV/TSV input converts in the same pass as parsing. JSON input
   makes a second pass because CSV headers are the union of keys across all
   objects. Small output uses a memory sink; large output streams to OPFS in
   4 MB batches.
6. **Change output format**: parsing and preview are independent of the chosen
   output. Changing the format only updates the requested download type and
   invalidates the previous output file. Small sources re-serialise the rows
   already retained in memory; large sources keep the same preview and start
   conversion when the user clicks Download. For JSON input, the header pass is
   skipped on download because the headers were already discovered during the
   preview parse. Output validation runs before the download is offered.
7. **Download**: small output uses the formatted string; large output hands a
   file-backed Blob to the browser, so the result never enters page memory.

## SIMD details

The kernel is compiled from `src/Logic/streaming/simd/scan.wat` with wabt 1.0.39
(SIMD is enabled by default) and embedded as a 594-byte WebAssembly module.

- CSV/TSV: scans for quote, delimiter, CR, LF.
- JSON: scans for quote, backslash, `{}[]`, comma, and whitespace in one pass.
- It returns all positions in a chunk at once, so there is one WASM call per
  chunk rather than one per delimiter.
- Non-ASCII bytes terminate the SIMD region; the parser falls back from that
  point. This is a correctness requirement, not just an optimization.
- `JSON.parse` remains the native parser. SIMD accelerates structural scanning;
  it does not replace JSON parsing.

Measured at 200 MB with SIMD forced on and off (same machine, same files):

| Workload | SIMD on | SIMD off | Change |
| --- | ---: | ---: | ---: |
| CSV → CSV | 2.12 s (94.3 MB/s) | 2.33 s (86.1 MB/s) | ~9% faster |
| JSON → CSV | 4.56–4.60 s | 4.46–4.62 s | neutral |

The limited JSON gain is expected: V8's string scanning is already vectorized,
and `JSON.parse` plus serialization dominate. The SIMD path is kept for both
formats with a safe fallback, and the benchmark can force either path.

## Measured results

Environment: Apple M4, Node.js 24.23.0, macOS, Chrome 158 headless. Synthetic
CSV/JSON rows with eight columns, local disk (no network).

### Worker pipeline (Node, output discarded)

| Input | Convert time | Throughput | Peak RSS | Output |
| --- | ---: | ---: | ---: | ---: |
| 1 GB CSV → CSV | 11.32 s | 90.5 MB/s | 606 MB | 1.02 GB |
| 1 GB JSON → CSV | 25.28 s | 40.5 MB/s | 533 MB | 629 MB |

Peak RSS is roughly flat between 100 MB and 1 GB (the remainder is Node/V8
baseline); memory tracks the largest row, not the file.

The old full-memory CSV path on 100 MB used **1.5 GB RSS** and a 0.93 s
parse/serialise step before the textarea, Worker clones, result string, syntax
highlighting, or download were involved. At 1 GB it would need roughly 15× the
input in heap and exceed a normal browser tab's budget.

### Real browser (Chrome, full UI)

| Input | End-to-end | Throughput | Peak JS heap | Max main-thread gap |
| --- | ---: | ---: | ---: | ---: |
| 1.2 MB CSV (small path) | 0.28 s | — | — | 87 ms |
| 100 MB CSV → CSV | 1.02 s | 98.6 MB/s | 5.5 MB | 52 ms |
| 1.1 GB CSV → CSV | 10.34 s | 106.5 MB/s | 6.5 MB | 51 ms |
| 1.1 GB CSV → JSON (earlier run) | 14.39 s | 76.5 MB/s | 8.2 MB | 52 ms |

The 1.1 GB CSV→CSV run produced a 1,153,905,698-byte OPFS file; the download
matched byte-for-byte. The preview reported all 9,296,000 rows while holding
only the first 200. The small-file run used the same parser and worker, kept all
12,000 rows, produced an in-memory Blob, and downloaded 1,261,480 bytes.

Runs vary a little with disk cache and background load. The "max main-thread
gap" is the longest interval between 50 ms heartbeat ticks during the
conversion; 51–55 ms is the normal range for large files.

## Reproduce

### Pipeline benchmark

```bash
# 1 GB default, CSV. Use BENCH_FORMAT=json for JSON.
BENCH_LARGE=1 npx vitest run \
  src/Logic/streaming/benchmarks/streaming.bench.test.ts

# 100 MB quick run
BENCH_LARGE=1 BENCH_SIZE_MB=100 \
  npx vitest run src/Logic/streaming/benchmarks/streaming.bench.test.ts

# Compare SIMD on/off
BENCH_LARGE=1 BENCH_SIZE_MB=200 BENCH_SIMD=0 \
  npx vitest run src/Logic/streaming/benchmarks/streaming.bench.test.ts

# Include the old in-memory path for a <= 256 MB comparison
BENCH_LARGE=1 BENCH_SIZE_MB=100 BENCH_BASELINE=1 \
  npx vitest run src/Logic/streaming/benchmarks/streaming.bench.test.ts
```

`npm run bench:large` runs the 1 GB CSV benchmark.

### Browser end-to-end

```bash
npm run build
npx vite preview --port 4173
# In another terminal:
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --no-sandbox --disable-gpu \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-data-tool about:blank

# Large/OPFS path
E2E_FILE=/path/to/large.csv E2E_URL='http://[::1]:4173/' \
  node scripts/e2e-streaming.mjs

# Small/in-memory path
E2E_MODE=small E2E_FILE=/path/to/small.csv E2E_URL='http://[::1]:4173/' \
  node scripts/e2e-streaming.mjs
```

The script uploads through the real file input, polls the UI, verifies OPFS and
the downloaded file for the large path, samples JS heap, and measures
main-thread heartbeat gaps. It also writes a screenshot to the OS temp folder.

## Further optimization evaluation

A measured evaluation of byte-level parsing, parallel JSON, direct-to-disk save,
and stage profiling is in
[optimization-evaluation.md](./optimization-evaluation.md). The short version:
CPU parse/serialise is the remaining bottleneck; byte-level CSV and parallel
JSON are the two options with meaningful upside, while direct save is a UX
feature rather than a throughput win.

## Notes and limits

- Large outputs are downloaded, not copied, so the browser never puts a
  multi-gigabyte result on the clipboard.
- Large JSON output is compact rather than pretty-printed. The small path still
  applies the existing pretty-printing.
- JSON input uses two passes to preserve union-of-keys header semantics;
  CSV/TSV input is single-pass.
- CSV/TSV input must have a header row and a consistent field count.
- JSON input must be a top-level array of objects.
- `OPFS` requires a modern browser and a secure context (`localhost` counts).
  If unavailable, the worker falls back to an in-memory Blob and says so.
