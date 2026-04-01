# Bible Resource Scraper

Node.js CLI that discovers BibleProject PDFs (downloads page, podcast transcripts via sitemap, classroom teacher notes), downloads new files using a persistent index, and merges them into one combined PDF.

## Requirements

- Node.js 18+ (see `.nvmrc` for a suggested local version)

## Install

```bash
npm install
```

## Quick start

- `npm start` — prints CLI help (same as `node src/index.js --help`).
- `npm run validate` — runs ESLint, Prettier check, and tests (matches CI).

Sample input files live under `input/` (`urls.txt`, `resources.csv`) so the examples below work without creating paths yourself. Add real URLs or CSV rows before expecting downloads.

## Usage

```bash
node src/index.js --scrape
node src/index.js --scrape --source downloads,podcasts,classroom
node src/index.js --scrape --dry-run
node src/index.js --input input/urls.txt
node src/index.js --csv input/resources.csv
node src/index.js --url "https://bibleproject.com/podcasts/some-episode/"
node src/index.js --scrape --input extras.txt
```

### Options

| Option          | Description                                                                           |
| --------------- | ------------------------------------------------------------------------------------- |
| `--scrape`      | Run auto-discovery                                                                    |
| `--source`      | `downloads`, `podcasts`, `classroom`, or `all` (comma-separated)                      |
| `--input`       | Text file: one URL per line (`#` comments allowed)                                    |
| `--csv`         | CSV with `url` and optional `category`, `type`                                        |
| `--url`         | Single URL                                                                            |
| `--output`      | Root directory for `data/`, `downloads/`, `logs/`                                     |
| `--type`        | Filter: `transcript`, `study-notes`, `teacher-notes`, `instructor-translation`, `all` |
| `--concurrency` | Parallel downloads (default 3)                                                        |
| `--dry-run`     | List URLs that would be downloaded; no index writes from crawlers                     |
| `--force`       | Ignore index and re-download                                                          |
| `--reset-index` | Clear `data/index.json` before running                                                |
| `--no-merge`    | Skip PDF merge step                                                                   |
| `--verbose`     | Verbose logs                                                                          |

## Layout

- `data/index.json` — download index + podcast/classroom discovery cache
- `downloads/individual/` — per-file PDFs
- `downloads/bible-resources-combined.pdf` — merged output
- `logs/scrape-YYYY-MM-DD.log` — log file

### Version control

This repository is set up to **commit** `data/` (including `index.json`) and `downloads/` (individual PDFs and the combined file) so clones share scrape state and assets. Only `logs/` stays ignored. Large repos: consider Git LFS if PDFs become too heavy for plain Git.

## Tests and quality

```bash
npm test
npm run test:coverage
npm run lint
npm run format:check
npm run validate
```

CI runs `npm run validate` and `npm audit --audit-level=high` on Node 18 and 20 (see `.github/workflows/ci.yml`). `validate` includes ESLint, Prettier, `tsc --noEmit`, and tests. Optional env names are listed in `.env.example` (the CLI does not load `.env` by default).

After `npm install`, Husky can run `lint-staged` on pre-commit (see `package.json` `prepare`).

## Notes

- First podcast pass can take several minutes (~500 ms between episode page requests).
- `--dry-run` runs discovery without updating the index (no checkpoint writes).
