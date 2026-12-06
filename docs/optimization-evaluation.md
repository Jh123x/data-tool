# Optimization evaluation

This evaluates four proposed next steps:

1. A byte-level WASM parser.
2. Parallel JSON parsing.
3. Direct-to-disk save after the user clicks Download.
4. Pipeline profiling.

Everything below is measured on the same generated fixtures, not estimated
from theory alone. The harness is
[`optimization-eval.test.ts`](../src/Logic/streaming/benchmarks/optimization-eval.test.ts)
and is gated so CI does not pay for it.

## Method

Environment: Apple M4, 10 CPUs, Node.js 24.23.0, macOS. Fixtures are the same
eight-column CSV/JSON rows used by the 1 GB benchmark, generated on local disk
and read from the page cache.

```bash
EVAL_OPTIMIZATIONS=1 npx vitest run \
  src/Logic/streaming/benchmarks/optimization-eval.test.ts
# or: npm run eval:optimizations
```

Results at 200 MB:

| Measurement | CSV | JSON |
| --- | ---: | ---: |
| Pipeline total (→ CSV) | 2.12 s | 4.59 s |
| `read` stage (file + UTF-8 decode) | 408 ms (19.2%) | 241 ms (5.3%) |
| `parse` stage (scan + parse + serialize) | 1,479 ms (69.7%) | 4,216 ms (91.9%) |
| `write` stage (encode + sink) | 232 ms (10.9%) | 124 ms (2.7%) |
| Standalone read+decode | 80 ms | 70 ms |
| Byte-level scan+copy prototype | **453 MB/s** | — |
| Current pipeline throughput | 94 MB/s | 44 MB/s |

The JSON parse stage is split across two passes: 1.77 s for the header-union
pass and 2.45 s for the conversion pass. The write measurement uses a null sink,
so browser OPFS writes will be a little slower, but read/decode is clearly not
the bottleneck.

## 1. Byte-level WASM parser

**Measured headroom:** a byte-level SIMD scan that never decodes to JS strings
and copies raw bytes ran at **453 MB/s**, versus 94 MB/s for the current
CSV→CSV pipeline. That is a 4.8× upper bound for CSV→CSV. A real parser still
has to validate quotes/field counts, escape output delimiters/quotes, and
handle format changes, so a realistic target is **2–3× for CSV/TSV**, less for
CSV→JSON.

**Where it helps:**

- CSV→CSV and TSV→CSV: largest gain. Most work can stay as bytes; comma/tab and
  quote escaping are byte operations.
- CSV→JSON: still needs field decoding and `JSON.stringify` per row, so expect
  a smaller gain.
- JSON input: only ~5% of time is read/decode, and `JSON.parse` dominates.
  A byte-level JSON splitter alone would not move the needle much.

**Cost and risk:** high. This means new byte-oriented CSV/TSV parsers, careful
UTF-8 field decoding, output escaping, chunk-boundary handling, and an extensive
parity/fuzz suite against the current string parser. It should be limited to
delimited input first, with JSON left on the existing path.

**Recommendation:** pursue for CSV/TSV if those formats matter; measure against
the existing 94 MB/s baseline and keep the string parser as a fallback during
migration.

## 2. Parallel JSON parsing

**Measured CPU scaling:** splitting the top-level JSON array at element
boundaries and parsing/serialising fragments in Node worker threads:

| Workers | Single-thread | Parallel | Speed-up |
| ---: | ---: | ---: | ---: |
| 4 | 0.77 s | 0.28 s | **2.76×** |
| 8 | 0.76 s | 0.20 s | **3.73×** |

This prototype measures `JSON.parse` plus per-row `JSON.stringify`, which is the
dominant work. Splitting/boundary scanning took ~0.32 s for 200 MB.

**What it means for the full pipeline:** JSON total is 4.59 s, of which 4.22 s
is parsing/serialising:

- Parallelise only pass 2: ~1.6× (4 workers).
- Parallelise both passes and merge header sets: ~2.2–2.5× (4 workers),
  ~3× with 8 workers, before browser worker startup and output concatenation.
- Output fragments must be concatenated in order. For JSON→CSV that is a
  ~121 MB copy at 200 MB input; roughly 0.1–0.2 s with OPFS.
- Header union can be parallelised with per-fragment sets merged after pass 1;
  the merge itself is cheap.

**Cost and risk:** high. Need element-aligned byte ranges, per-fragment header
merging, ordered temp output files, a worker pool, progress/ETA across
fragments, cancellation, and memory budgeting (each worker holds its own rows
and buffers). Browser worker startup and OPFS write contention will reduce the
ideal speed-up.

**Recommendation:** if JSON is the priority, prototype a JSON-only parallel
worker pool. It has the highest leverage for JSON because 92% of the time is in
the parse/serialise stage.

## 3. Direct-to-disk after Download

The constraint is correct: **validate before the user downloads**. That means
the complete output has to exist somewhere first; today that is the OPFS file.

**Performance conclusion:** direct save after the click is **not a meaningful
performance optimization**. The app now keeps parse and output separate: format
changes retain the preview and do not re-read the input; large conversions start
on Download. Validation still happens before download, so the complete output
must exist first. The current download already hands a file-backed Blob to the
browser; it streams from OPFS to the download manager without entering JS
memory. `showSaveFilePicker()` + `createWritable()` would still
read OPFS and write the destination, so the I/O volume is the same. It cannot
remove the OPFS write, because validation happens before download. At best it
removes the blob-URL/download-manager layer.

**What it does improve:** user chooses path/name, can show byte progress, and
the app can delete the OPFS temp file after a successful copy. It is a UX
feature, not a throughput feature.

**Browser support and risk:** `showSaveFilePicker` is Chromium desktop only.
Firefox/Safari need the current blob-URL fallback. The picker must be opened
from a user gesture (the Download click), and a denied/cancelled picker must
retain the OPFS file for a retry.

**Validation status:** the pipeline now fails conversion before `done` if the
written row count does not match the parsed row count or if a non-empty input
produces a zero-byte output. `sink.close()` must also succeed. That is cheap and
sufficient as a “safe to download” gate. A full re-read/reparse of a 1.9 GB
output would add seconds and is not recommended; a tail read to confirm the
JSON closing bracket or final CSV row is the only extra check worth adding.

**Recommendation:** implement as an optional Chromium UX enhancement if desired,
after validation. Do not count it as a performance win. For real I/O gains,
evaluate worker-side OPFS `createSyncAccessHandle` writes, or write directly to
the destination during conversion (which conflicts with the
validate-before-download requirement).

## 4. Profiling

The `onStage` hook added to the pipeline reports `read`, `parse`, `write`, and
`close` durations per pass with negligible overhead when disabled. The harness
aggregates them:

- **CSV:** 69.7% parse/serialise, 19.2% read/decode, 10.9% write.
- **JSON:** 91.9% parse/serialise, 5.3% read/decode, 2.7% write.
- Standalone read+decode is only 70–80 ms for 200 MB; the read stage in the
  pipeline is larger because it includes async scheduling and GC while the
  parser is working.

**Conclusion:** the remaining headroom is CPU, not I/O. `io_uring` and
direct-to-disk cannot move the dominant cost. Byte-level CSV parsing and
parallel JSON parsing are the two options with measured, meaningful upside.

## Decision matrix

| Option | Expected gain | Effort | Risk | Priority |
| --- | ---: | ---: | ---: | ---: |
| Byte-level CSV/TSV parser | 2–3× for CSV/TSV | High | Medium-high | 1 (CSV workloads) |
| Parallel JSON parser | 2–3× for JSON | High | High | 1 (JSON workloads) |
| Direct-to-disk save | ~0 performance; UX only | Medium | Medium | 3 |
| Stage profiling | Enabler for the above | Low | Low | Done |

**Recommended order:** choose based on the dominant input format — byte-level
CSV/TSV first for CSV workloads, parallel JSON first for JSON workloads. Keep
the profile harness and re-run it after each change. Treat direct-to-disk save
as a separate UX decision, not part of the performance roadmap.
