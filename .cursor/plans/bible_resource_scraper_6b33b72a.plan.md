---
name: Bible Resource Scraper
overview: 'Implement the Node.js CLI described in [PLAN.md](PLAN.md) using test-driven development: scaffold with a test runner and fixtures, then for each module write failing tests first, implement, and refactor. Build shared HTTP/index utilities, three discovery trees, downloader, PDF merger, CLI orchestrator, plus manual verification dry-runs. Implementation is present under `src/` with tests under `test/`; CI runs `npm run validate` on Node 18 and 20.'
todos:
  - id: scaffold
    content: npm init, dependencies, config.js, directory layout, test runner + npm test script
    status: completed
  - id: test-fixtures
    content: Add test/fixtures (HTML/XML snippets, tiny PDFs) and HTTP mocking strategy (inject fetch or nock)
    status: completed
  - id: utils-fetcher-logger
    content: TDD — tests then fetcher.js, logger.js, sanitize.js, rateLimit.js
    status: completed
  - id: index-manager
    content: TDD — tests then indexManager.js (temp dirs, atomic writes, TTL, checkpoints)
    status: completed
  - id: discovery-trees
    content: TDD — tests with fixtures then DownloadsPage, Podcast, Classroom crawlers
    status: completed
  - id: input-scrapers
    content: TDD — parseTextFile, parseCsv, scrapers/router
    status: completed
  - id: download-merge
    content: TDD — downloader (mocked HTTP) and pdfMerger (fixture PDFs)
    status: completed
  - id: cli-orchestrator
    content: TDD where practical — unit tests for argv parsing/router; integration test for full dry-run with mocks
    status: completed
  - id: verify
    content: npm test green; PLAN.md manual dry-runs; adjust selectors if live HTML differs
    status: completed
isProject: false
---

# Bible Resource Scraper — Implementation Plan

This plan is derived from [PLAN.md](PLAN.md). It preserves the same architecture, data flow, and tech choices (`axios`, `cheerio`, `pdf-lib`, `winston`, `yargs`, `p-limit`, `cli-progress`, `csv-parse`).

## Test-driven development (TDD)

**Workflow:** For each feature area, follow red → green → refactor: write a failing test that specifies behavior, implement the minimum code to pass, then clean up. Do not add production code without a test driving it except thin wiring in `index.js` where an integration test covers the path.

**Test stack (recommended):**

- **Runner:** Node.js built-in `[node:test](https://nodejs.org/api/test.html)` + `node:assert` — no extra runner dependency; use `node --test` / `"test": "node --test"` in `package.json`.
- **Alternatives:** Vitest or Jest if the team prefers watch mode and richer matchers; keep one runner only.

**HTTP and I/O isolation:**

- **Crawlers / fetcher:** Prefer **dependency injection** — crawlers accept an async `fetchText(url)` or the shared `fetcher` instance so tests pass a stub that returns fixture strings from `test/fixtures/` (saved HTML/XML snippets from PLAN.md shapes). Avoid live network calls in unit tests.
- **Optional:** `[nock](https://github.com/nock/nock)` or similar to assert exact URLs when testing axios integration without DI — use only if injection is awkward for a given module.
- **indexManager:** Use `fs.mkdtemp` / temp directories in tests; assert file contents and atomic rename behavior after `add` / checkpoints.
- **downloader:** Mock HTTP stream responses; assert writes to temp files and calls to `indexManager.add`.
- **pdfMerger:** Use tiny valid PDFs — generate minimal PDFs with `pdf-lib` in test setup, or commit small binary fixtures under `test/fixtures/pdfs/`.

**What to test (priority):**

| Area                    | Focus                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sanitize`, `rateLimit` | Pure functions — exhaustive edge cases                                                                                                                                    |
| `indexManager`          | Schema, `has`/`add`, TTL for no-transcript, `addDiscoveredPage` ordering, `reset`, corrupt JSON                                                                           |
| Parsers / crawlers      | Cheerio extraction against fixture HTML; sitemap XML parsing; episode slug filtering                                                                                      |
| `PodcastCrawler`        | With stub fetcher — sitemap → episode list; no PDF → `markNoTranscript`; with PDF → URL extracted                                                                         |
| `ClassroomCrawler`      | Stub `head` or inject client — 200 vs 404 paths                                                                                                                           |
| `downloader`            | Retries, skip when indexed, re-download when file missing                                                                                                                 |
| `pdfMerger`             | Append order, corrupt file skip, `buildFromAll`                                                                                                                           |
| CLI                     | Parse `yargs` argv into options object (snapshot or table tests); one integration test: mocked discovery returns N URLs, `--dry-run` exits 0 and does not write downloads |

**Coverage:** Add `"test:coverage": "c8 node --test"` (or built-in coverage if using a newer Node with experimental coverage) as a non-blocking goal; prioritize correctness on critical paths over percentage.

**Manual verification (still required):** TDD does not replace PLAN.md Step 14 — run `--scrape --dry-run` against the real site periodically to catch HTML/sitemap changes; update fixtures when the public markup changes.

## Current state

- The CLI, `package.json`, and `src/` tree are implemented; [README.md](README.md) documents usage, tests, and `npm run validate`.
- Sample inputs ship under `input/` (`urls.txt`, `resources.csv`) for `--input` / `--csv` examples.
- All behavior, CLI flags, index schema, and folder layout remain specified in PLAN.md — treat that document as the source of truth for edge cases (no-transcript TTL, checkpoints, dedup by URL).

## Architecture (reference)

```mermaid
flowchart LR
  subgraph discovery [Discovery]
    D[DownloadsPageCrawler]
    P[PodcastCrawler]
    C[ClassroomCrawler]
  end
  subgraph io [I_O]
    F[fetcher.js]
    IM[indexManager.js]
    DL[downloader.js]
    PM[pdfMerger.js]
  end
  CLI[index.js] --> discovery
  CLI --> IM
  discovery --> F
  DL --> IM
  CLI --> DL
  CLI --> PM
  PM --> IM
```

## Implementation order (test-first within each step)

### 1. Scaffolding and configuration

- Run `npm init`, add dependencies from PLAN.md (axios, cheerio, csv-parse, cli-progress, pdf-lib, winston, p-limit, yargs).
- Add devDependencies as needed: `c8` for coverage (optional); avoid duplicate test frameworks.
- `**npm test**` runs `node --test` (or chosen runner) over `test/**/*.test.js` (or co-located `*.test.js`).
- Add `[src/config.js](src/config.js)`: paths (`data/index.json`, `downloads/individual/`, combined PDF, logs), concurrency (3), retries (3), page-fetch delay (500ms), user-agent, sitemap URL, podcast show slugs for fallback crawl, classroom document URL templates, no-transcript TTL (30 days).
- Create `test/fixtures/` for HTML/XML/PDF snippets; document naming (e.g. `downloads-page-sample.html`, `sitemap-sample.xml`).
- Create empty directories: `data/`, `downloads/individual/`, `logs/`, `input/` with sample `urls.txt` / `resources.csv` if desired (optional; PLAN shows them).

### 2. Shared utilities

- **Tests first:** `sanitize` and `rateLimit` — pure, fast; `fetcher` — mock axios or inject transport; `logger` — optional smoke test or skip if only winston wiring.
- Then implement: `[src/utils/fetcher.js](src/utils/fetcher.js)`, `[src/utils/logger.js](src/utils/logger.js)`, `[src/utils/sanitize.js](src/utils/sanitize.js)`, `[src/utils/rateLimit.js](src/utils/rateLimit.js)`.

### 3. Index manager (critical path)

- **Tests first:** empty file → default shape; `add`/`has`; atomic write visible on disk; `markNoTranscript` + `isNoTranscript` before/after TTL boundary; `addDiscoveredPage` persistence for crash-safety story.
- Then implement: `[src/indexManager.js](src/indexManager.js)` — schema, `discoveredPages`, atomic temp+rename, full API from PLAN.md.

### 4. Discovery modules

- **Tests first:** fixture HTML for downloads page (minimal accordion + Transcript/Study Notes links); fixture sitemap + fixture episode pages (with/without PDF); fixture classroom listing + HEAD behavior mocked.
- Then implement: `[src/discovery/DownloadsPageCrawler.js](src/discovery/DownloadsPageCrawler.js)`, `[src/discovery/PodcastCrawler.js](src/discovery/PodcastCrawler.js)`, `[src/discovery/ClassroomCrawler.js](src/discovery/ClassroomCrawler.js)` with injectable fetch/head for tests.

### 5. Scrapers and input

- **Tests first:** `parseTextFile` / `parseCsv` with sample files in `test/fixtures/`; router classification table.
- Then implement: `[src/scrapers/BaseScraper.js](src/scrapers/BaseScraper.js)`, `[PodcastScraper.js](src/scrapers/PodcastScraper.js)`, `[DirectDownloader.js](src/scrapers/DirectDownloader.js)`, `[src/input/parseTextFile.js](src/input/parseTextFile.js)`, `[parseCsv.js](src/input/parseCsv.js)`.

### 6. Download and merge

- **Tests first:** downloader with mocked streams and temp output dir; pdfMerger with two tiny PDFs and one corrupt file case.
- Then implement: `[src/downloader.js](src/downloader.js)`, `[src/pdfMerger.js](src/pdfMerger.js)`.

### 7. CLI and orchestration

- **Tests first:** argv → options object; one integration test with all network/disk mocked that asserts dry-run does not download.
- Then implement: `[src/index.js](src/index.js)` — `yargs`, full orchestrator, summary + log file.

### 8. Documentation and verification

- Expand [README.md](README.md) with install, `npm test`, usage examples, and data directory layout.
- **Automated:** `npm test` must pass before considering a milestone done.
- **Manual (PLAN Step 14):** `--dry-run` per `--source`, full run twice, delete-one-file re-run, merge sanity, mixed `--input`, sitemap fallback via bad URL — update fixtures if public markup changes.

## Risks and notes

- **HTML selectors**: Downloads page structure must be validated against live HTML during Step 4; PLAN suggests verifying accordion/title association at build time. When the site changes, update `test/fixtures` and production selectors together.
- **Podcast volume**: First run ~633 episode fetches at 500ms is ~5–6 minutes — expected.
- **TDD scope**: End-to-end tests that hit bibleproject.com are optional and slow; rely on fixtures + manual smoke for production HTML.
- **Scope**: Implement PLAN as specified; avoid extra sources or features not in PLAN unless explicitly added later.
