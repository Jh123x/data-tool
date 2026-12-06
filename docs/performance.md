# Large-file performance

Data Tool used to cap uploads at 10 MB and materialise every input as one giant
JavaScript string. That made 1 GB inputs impossible: the string alone is huge,
the controlled textarea would freeze, and `JSON.parse` / papaparse would build
millions of row objects (multiple gigabytes of heap) before any preview appeared.

Large files now take a separate streaming path. The result: a **1.1 GB CSV
converts end-to-end in ~11–13 seconds**, the page stays responsive, and the
browser's JavaScript heap stays under **9 MB**.

## What changed

| Before | After |
| --- | --- |
| 10 MB hard upload cap | No practical file-size cap |
| Whole file read into one string | `File.stream()` decoded incrementally as UTF-8 |
| File contents rendered into a controlled textarea | Files over 8 MB replace the editor with a file card |
| Whole file structured-cloned to a Worker | The `File` handle is cloned; bytes stream in the Worker |
| Full parse into an array of row objects | One row at a time; only 200 preview rows retained |
| Full output string built, cloned, then highlighted | Output streamed to OPFS in 4 MB batches and downloaded from disk |
| JSON pretty-print reparsed the whole result | Large outputs are streamed compact and never reparsed |
| Debounce + main-thread render blocked by parsing | Worker progress messages only; main thread stays free |

### Pipeline

1. **Input**: `file.stream()` → `TextDecoder` (streaming) → incremental parser.
2. **Parse**:
   - CSV/TSV: an incremental RFC-4180-style state machine handles quotes,
     escaped quotes, CRLF, BOM, blank lines, and multi-chunk fields.
   - JSON: an incremental top-level-array splitter emits one raw element at a
     time; each element is `JSON.parse`d on its own.
3. **Metadata**: row count and union headers are collected while parsing. The
   first 200 rows are kept for the preview (12 rows are sent early).
4. **Convert**:
   - CSV/TSV input is converted in the same pass as parsing.
   - JSON input makes a second pass because the CSV header needs the union of
     keys from every object (matching the existing converter's behaviour).
5. **Write**: output is appended to an Origin Private File System (OPFS) file
   through a writable stream. The download button hands that file-backed Blob
   to the browser, which streams it from disk.
6. **Progress**: throttled messages every ~100 ms carry bytes, rows, speed, ETA,
   and phase. Cancelling terminates the Worker; partial OPFS files are cleaned
   up.

If OPFS is blocked, the Worker falls back to a memory-backed Blob and the UI
says so. The fallback still avoids a controlled textarea and full-file parser,
but very large outputs then depend on available memory.

## Measured results

Environment: Apple M4, Node.js 24.23.0, macOS, Chrome 158 headless. Synthetic
CSV/JSON rows with eight columns, measured on local disk (no network).

### Worker pipeline (Node, output discarded)

| Input | Convert time | Throughput | Peak RSS | Output |
| --- | ---: | ---: | ---: | ---: |
| 100 MB CSV → CSV | 1.14 s | 87.8 MB/s | 532 MB | 100 MB |
| 1 GB CSV → CSV | 11.94 s | 85.7 MB/s | 559 MB | 1.02 GB |
| 1 GB JSON → CSV | 21.20 s | 48.3 MB/s | 517 MB | 629 MB |

Peak RSS is roughly flat between 100 MB and 1 GB (the remainder is Node/V8
baseline), which is the point: memory tracks the largest row, not the file.

For comparison, the old full-memory CSV path on 100 MB used **1.5 GB RSS** and a
0.93 s parse/serialise step, before the textarea, Worker clones, result string,
syntax highlighting, or download were involved. At 1 GB it would need roughly
15× the input size and exceed a normal browser tab's heap.

### Real browser (Chrome, full UI)

| Input | End-to-end | Throughput | Peak JS heap | Max main-thread gap |
| --- | ---: | ---: | ---: | ---: |
| 100 MB CSV | 1.28 s | 78.7 MB/s | 6.2 MB | 51 ms |
| 1.1 GB CSV → CSV | 11.10 s | 99.2 MB/s | 8.0 MB | 52 ms |
| 1.1 GB CSV → JSON | 14.39 s | 76.5 MB/s | 8.2 MB | 52 ms |
| 256 MB JSON → CSV | 5.07 s | 50.5 MB/s | 8.0 MB | 52 ms |

Runs vary a little with disk cache and background load; a second 1.1 GB run
measured 13.4 s. Every run kept the main-thread gap at 51–55 ms.

The 1.1 GB CSV→CSV browser run produced a 1,153,905,698-byte OPFS file, the
download matched it byte-for-byte, and the preview reported all 9,296,000 rows
while holding only the first 200. The CSV→JSON run produced a 1.90 GB JSON file
and downloaded it without growing the JS heap. The "max main-thread gap" is the longest interval
between 50 ms heartbeat ticks during the conversion. Switching the same 100 MB
file from CSV output to JSON re-ran the pipeline and produced a 176 MB
`application/json` file in 1.26 s, with one output file left in OPFS.

## Reproduce

### Pipeline benchmark

```bash
# 100 MB CSV
BENCH_LARGE=1 BENCH_SIZE_MB=100 BENCH_FORMAT=csv \
  npx vitest run src/Logic/streaming/large.bench.test.ts

# 1 GB JSON
BENCH_LARGE=1 BENCH_SIZE_MB=1024 BENCH_FORMAT=json \
  npx vitest run src/Logic/streaming/large.bench.test.ts

# Include the old in-memory path for a <= 256 MB comparison
BENCH_LARGE=1 BENCH_SIZE_MB=100 BENCH_BASELINE=1 \
  npx vitest run src/Logic/streaming/large.bench.test.ts
```

### Browser end-to-end

```bash
npm run build
npx vite preview --port 4173
# In another terminal, launch Chrome with remote debugging:
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --no-sandbox --disable-gpu \
  --remote-debugging-port=9222 \
  --user-data-dir=/tmp/chrome-data-tool about:blank

E2E_FILE=/path/to/large.csv E2E_URL='http://[::1]:4173/' \
  node scripts/e2e-large.mjs
```

The script uploads the file through the real file input, polls the UI, verifies
the OPFS output and the downloaded file, samples JS heap, and measures
main-thread heartbeat gaps. It also writes a screenshot to the OS temp folder.

## Notes and limits

- Large-file outputs are downloaded, not copied, so the browser never has to
  hold the result in the clipboard.
- Large JSON output is compact rather than pretty-printed. Pretty-printing would
  require reparsing or buffering the whole result.
- JSON input uses two passes to preserve the existing union-of-keys header
  semantics. CSV/TSV input is single-pass.
- CSV/TSV input must still have a header row and a consistent field count; the
  streaming parser fails fast with the same style of error as the existing
  converter.
- The streaming path intentionally only accepts JSON arrays of objects.
- `OPFS` requires a modern browser and a secure context (`localhost` counts).
  The memory fallback keeps the feature usable elsewhere.
