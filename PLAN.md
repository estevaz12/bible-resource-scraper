# Bible Resource Scraper — Implementation Plan

## Goal

Build a Node.js CLI tool that automatically discovers and downloads transcripts, study notes, and teacher notes (PDFs) from BibleProject, then merges all collected PDFs into a single combined output file. The scraper crawls BibleProject's site to find all downloadable resources without needing individual URLs. It maintains a persistent index of previously downloaded URLs so each run only fetches new/unseen content. Designed to be extensible for future sources beyond BibleProject.

---

## Site Analysis (BibleProject)

### Source 1: Downloads Page — `bibleproject.com/downloads/`

A single, long page with **20 collapsible accordion sections** containing ~275 video entries total. Each entry can have up to 4 download buttons: **Video**, **Poster**, **Transcript**, and **Study Notes**. Not all entries have all types (e.g., most NT Overviews have no Transcript).

**Key HTML structure observed:**

- The page renders all sections and links in the initial HTML (accordions are CSS-toggled, not lazy-loaded).
- Each download button is a plain `<a>` tag with a direct `href`.
- No JavaScript triggers, no modals, no auth required.

**URL patterns for downloadable assets:**

| Type        | Domain                          | Path Pattern                                         | Format         |
| ----------- | ------------------------------- | ---------------------------------------------------- | -------------- |
| Transcripts | `d1bsmz3sdihplr.cloudfront.net` | `/media/Transcripts/{filename}.pdf`                  | PDF            |
| Posters     | `d1bsmz3sdihplr.cloudfront.net` | `/media/Posters%20Download/{filename}.jpg`           | JPG            |
| Videos      | `bibleproject.com`              | `/d/?url=https://stream.mux.com/...&filename=...mp4` | MP4 (redirect) |
| Study Notes | `d1bsmz3sdihplr.cloudfront.net` | **Varies — see below**                               | PDF            |

**Study Notes URL paths are inconsistent** (verified from 70 Study Notes links on the page). There is no single predictable pattern. Examples:

- `/media/Study%20Notes/BP_Studyguide_HE_2021.pdf`
- `/media/The%20Wilderness/Wilderness%20Group%20Study%20Updated.pdf`
- `/media/Redemption/Redemption%20Group%20Study.pdf`
- `/media/The%20Exodus%20Way/Updated%20Assets/Exodus%20Way%20Group%20Study%20UPDATED.pdf`

Because of this, **Study Notes URLs must be extracted from the page HTML** — they cannot be constructed from a pattern. The scraper should find all `<a>` tags with text content "Study Notes" and capture their `href` values.

**Categories on the page (20 accordion sections):**
Old Testament Overviews (41), New Testament Overviews (32), Biblical Themes (31), Sermon on the Mount (10), Sermon on the Mount Visual Commentaries (14), How to Read the Bible (19), Insights (31), God and Spiritual Beings (8), Royal Priesthood (6), Creation (5), Character of God Word Studies (6), Word Studies (3), Bad Words (3), Advent (4), Luke-Acts (9), Wisdom (3), The Shema (6), Torah (7), The Deuterocanon / Apocrypha (10), Streetlights Remix (27 — mostly Video+Poster only)

### Source 2: Podcast Episodes

BibleProject has **2 podcast shows**:

| Show                       | Slug                         | ~Episodes |
| -------------------------- | ---------------------------- | --------- |
| BibleProject Podcast       | `the-bible-project-podcast`  | ~500+     |
| Exploring My Strange Bible | `exploring-my-strange-bible` | ~130+     |

**Discovery via sitemap (preferred):** BibleProject has a sitemap at `bibleproject.com/sitemap-en.xml` containing **633 individual episode URLs** (verified). This is a flat list of all `/podcasts/{episode-slug}/` URLs across both shows. Using the sitemap replaces the entire 3-level crawl (shows → series → episodes) with a single XML fetch.

**Fallback crawl (if sitemap unavailable):** Each show page (`/podcasts/shows/{show}/?tab=series`) lists all series. Each series page (`/podcasts/series/{slug}/`) lists all episodes. All content is statically rendered — no lazy loading on these paths. **Do NOT use the Episodes tab** on the show page — it uses lazy loading ("Load more episodes" button).

**Episode page structure:**

- Each episode page has a **Download** button (audio MP3) and optionally a **Transcript** button (PDF).
- The Transcript button is a plain `<a>` tag linking to a PDF on CloudFront.
- **Not all episodes have transcripts.** The scraper must check each episode page for a transcript link and skip gracefully if none is found.

**Transcript URL patterns on CloudFront (inconsistent paths):**

- BibleProject Podcast: `/media/Podcast%20Transcripts/TBP%20Transcripts/{filename}.pdf`
- EMSB (in subfolder): `/media/Podcast%20Transcripts/EMSB%20Podcasts/{filename}.pdf`
- EMSB (no subfolder): `/media/{filename}.pdf`
- Other patterns exist

Because the CDN paths vary, **transcript URLs must be extracted from each episode page** — they cannot be constructed from a pattern. The scraper should find `<a>` tags where `href` contains `cloudfront.net` and ends in `.pdf`.

**EMSB transcript availability (tested):**

- Some EMSB episodes have transcripts (e.g., Ecclesiastes Part 2, Torah Crash Course Part 1) — confirmed
- Some do not (e.g., Prayer and Paradise) — confirmed
- The scraper should process all EMSB episodes but expect a lower hit rate than the main BibleProject Podcast

### Source 3: Classroom Teacher Notes — `bibleproject.com/classroom/`

**Discovery:** The classroom home page (`/classroom/`) lists all classes. Currently **15 classes**, all rendered in the initial HTML.

**Verified class slugs:**
messianic-torah, rise-of-the-messiah, ephesians, 1-corinthians-lucy-peppiatt, joseph, jacob, abraham, ezekiel, heaven-and-earth, adam-to-noah, noah-to-abraham, jonah, exodus-overview-carmen-imes, introduction-to-the-hebrew-bible, art-of-biblical-words

**Download structure:** Each class has a `/downloads` page with **Download** buttons for available resources. The buttons are JavaScript-triggered (not plain `<a href>` tags), but the PDF URLs follow **predictable patterns** based on the class slug:

| Resource Type            | URL Pattern                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Teacher Notes            | `https://documents.bibleproject.com/classroom/teacher-notes/{class-slug}-teacher-notes.pdf`                   |
| Instructor's Translation | `https://documents.bibleproject.com/classroom/instructor-translation/{class-slug}-instructor-translation.pdf` |

**Not all classes have all resource types.** The scraper should attempt both URL patterns for each class and handle 404s gracefully (use HEAD requests to validate before downloading).

**Verified examples:**

- Messianic Torah → teacher-notes only
- Ephesians → both teacher-notes and instructor-translation

---

## Core Concepts

### 1. Auto-Discovery (Crawl Engine)

When `--scrape` is used, the scraper automatically discovers all downloadable PDFs by crawling three independent source trees:

```
Source Tree 1: Downloads Page (1 page fetch)
  bibleproject.com/downloads/
  └── Parse HTML → extract all "Transcript" + "Study Notes" <a href> links
  Result: ~150-200 PDF URLs

Source Tree 2: Podcasts (1 sitemap fetch + ~633 episode page fetches)
  bibleproject.com/sitemap-en.xml
  └── Parse XML → filter for /podcasts/{episode-slug}/ URLs (633 episodes)
      └── For each episode: fetch page, extract <a> with cloudfront + .pdf
          └── If transcript link found → add to download list
          └── If no transcript → skip (not all episodes have them)
  Fallback (if sitemap 404s): crawl shows → series → episodes
  Result: ~400-500 PDF URLs (not all 633 episodes have transcripts)

Source Tree 3: Classroom (1 page fetch + ~30 HEAD requests)
  bibleproject.com/classroom/
  └── Extract all /classroom/{slug} links (15 classes)
      └── For each class: HEAD request to check existence of:
          - documents.bibleproject.com/classroom/teacher-notes/{slug}-teacher-notes.pdf
          - documents.bibleproject.com/classroom/instructor-translation/{slug}-instructor-translation.pdf
      └── If 200 → add to download list. If 404 → skip.
  Result: ~20-25 PDF URLs
```

Each tree runs independently. All discovered PDF URLs are collected, deduplicated, diffed against the index, and only new ones are downloaded. If a resource has no transcript, study notes, or teacher notes — it's simply skipped.

**Rate limiting during crawl:** The podcast crawl involves ~633 episode page fetches. Use:

- Sequential episode processing with 500ms delay between page fetches
- Parallel downloads of actual PDFs (3 concurrent, as before)

### 2. Download Index (Persistent State)

A JSON file (`data/index.json`) that tracks every URL the scraper has already processed and caches discovered page lists for incremental crawling.

**Schema:**

```json
{
  "version": 1,
  "lastRun": "2026-04-01T12:00:00Z",
  "entries": {
    "https://d1bsmz3sdihplr.cloudfront.net/media/Transcripts/01%20TaNak%20OT%20Transcript.pdf": {
      "localFile": "downloads/individual/bibleproject/downloads-page/old-testament-overviews/01-tanak-ot-transcript.pdf",
      "title": "TaNaK / Old Testament — Transcript",
      "category": "Old Testament Overviews",
      "type": "transcript",
      "source": "downloads-page",
      "downloadedAt": "2026-04-01T12:00:05Z",
      "fileSize": 245832
    }
  },
  "discoveredPages": {
    "podcast-episodes": [
      "gods-first-commands-in-the-bible",
      "what-makes-the-10-commandments-special",
      "..."
    ],
    "podcast-episodes-no-transcript": ["prayer-and-paradise", "..."],
    "classroom-classes": ["messianic-torah", "ephesians", "..."]
  }
}
```

**`discoveredPages` caching for incremental crawling:**

- `podcast-episodes`: All episode slugs seen so far. On subsequent runs, only newly added episodes (present in sitemap but not in this list) need their pages fetched.
- `podcast-episodes-no-transcript`: Episode slugs confirmed to have no transcript at the time of last check, stored with a timestamp. **BibleProject adds transcripts retroactively** — an episode that had no transcript last week may have one now. To handle this, entries in this cache expire after a configurable TTL (default: 30 days). Once expired, the episode page is re-fetched on the next `--scrape` run to check again. This means the scraper will periodically re-visit transcript-less episodes without hammering the site on every run.
- `classroom-classes`: All class slugs seen so far. Only newly added classes need HEAD requests.

**Crawl checkpoint behavior:** During the podcast crawl, update `discoveredPages.podcast-episodes` incrementally after each episode is processed (not just at the end of the crawl). This way, if the crawl is interrupted at episode 300/633, the next run only needs to process the remaining ~333 episodes.

**Other behavior:**

- Before downloading any PDF URL, check if it exists in `entries` — if yes, skip it.
- After a successful download, immediately write the new entry to the index (atomic write: write to `.tmp` then rename).
- The `--force` flag bypasses the index and re-downloads everything.
- The `--reset-index` flag clears the index to start fresh.

### 3. PDF Merging

After all new PDFs are downloaded, they are appended to a single combined PDF file. Simple concatenation — no table of contents, no reformatting, no specific ordering, just page-after-page assembly.

**Behavior:**

- Individual PDFs are saved to `downloads/individual/` (organized by source, used as the working cache).
- The merged output is saved to `downloads/bible-resources-combined.pdf`.
- On each run, if new PDFs were downloaded, they are **appended to the existing combined PDF**. If the combined PDF doesn't exist yet, it's created from all individual PDFs found in the index.
- Order doesn't matter — new PDFs are simply appended in whatever order they were downloaded.
- If no new PDFs were downloaded in a run, the merge step is skipped.

**Library:** `pdf-lib` — pure JavaScript, no native dependencies, can load and merge PDFs efficiently.

### 4. Dual-Mode Triggering

**Mode A: Auto-discover (`--scrape`)** — Crawls all three source trees (downloads page, podcasts via sitemap, classroom), discovers every available PDF, diffs against the index, and downloads only new ones. This is the primary mode.

**Mode B: Input file (`--input` / `--csv`)** — Reads URLs from a user-provided text file or CSV, diffs against the index, and downloads only new ones. Use this to add specific URLs that aren't discovered by the crawler (e.g., one-off resources).

Both modes can be combined: `node src/index.js --scrape --input extras.txt`

### 5. Deduplication Across Sources

Some content may appear on multiple sources (e.g., a topic could have a transcript on both the downloads page and as a podcast transcript, pointing to the same PDF URL). The orchestrator deduplicates by URL before downloading, so the same PDF is never downloaded twice regardless of how many discovery paths find it.

---

## Architecture

```
bible-resource-scraper/
├── src/
│   ├── index.js              # CLI entry point + orchestrator
│   ├── config.js             # Default paths, concurrency, user-agent, show slugs, classroom patterns
│   ├── input/
│   │   ├── parseTextFile.js  # Parse urls.txt (one URL per line)
│   │   └── parseCsv.js       # Parse CSV with columns: url, category (optional), type (optional)
│   ├── discovery/
│   │   ├── DownloadsPageCrawler.js   # Crawl bibleproject.com/downloads/
│   │   ├── PodcastCrawler.js         # Sitemap-based episode discovery + transcript extraction
│   │   └── ClassroomCrawler.js       # Crawl classroom home → construct + validate teacher notes URLs
│   ├── scrapers/
│   │   ├── BaseScraper.js    # Abstract base: fetch page, find links
│   │   ├── PodcastScraper.js        # Extract transcript link from single episode page
│   │   └── DirectDownloader.js      # Handle direct PDF URLs
│   ├── downloader.js         # HTTP download with retries, progress, filename handling
│   ├── indexManager.js       # Read/write/query the persistent download index + discovery cache
│   ├── pdfMerger.js          # Merge/append PDFs into combined output
│   └── utils/
│       ├── logger.js         # Structured logging (info, warn, error)
│       ├── sanitize.js       # Sanitize filenames for Windows/Mac/Linux
│       ├── rateLimit.js      # Request throttling to be respectful to server
│       └── fetcher.js        # Shared axios instance with retry, delay, in-memory page cache
├── input/
│   ├── urls.txt              # User-provided URL list
│   └── resources.csv         # User-provided CSV
├── data/
│   └── index.json            # Persistent download index + discovered pages cache
├── downloads/
│   ├── individual/           # Individual PDFs organized by source
│   │   └── bibleproject/
│   │       ├── downloads-page/
│   │       │   ├── old-testament-overviews/
│   │       │   ├── biblical-themes/
│   │       │   └── .../
│   │       ├── podcasts/
│   │       │   ├── the-10-commandments/
│   │       │   └── .../
│   │       └── classroom/
│   │           ├── teacher-notes/
│   │           └── instructor-translation/
│   └── bible-resources-combined.pdf
├── logs/
│   └── scrape-YYYY-MM-DD.log
├── package.json
└── README.md
```

---

## Implementation Steps

### Step 1: Project scaffolding

- `npm init`, install dependencies
- Set up `config.js` with:
  - Download directory, concurrency (3 downloads), retry count (3), delay between page fetches (500ms)
  - User-agent string
  - Sitemap URL: `https://bibleproject.com/sitemap-en.xml`
  - Known show slugs (for fallback crawl): `['the-bible-project-podcast', 'exploring-my-strange-bible']`
  - Classroom resource URL patterns (teacher-notes, instructor-translation)
  - No-transcript TTL: 30 days (re-check episodes previously found to have no transcript)
  - Index file path, combined PDF output path

### Step 2: Shared Fetcher (`utils/fetcher.js`)

- Wraps `axios` with:
  - Default headers (user-agent)
  - Retry logic (3 attempts, exponential backoff)
  - Configurable delay between requests (default 500ms)
  - In-memory page cache (keyed by URL) for the duration of a single run
- Used by all crawlers and scrapers

### Step 3: Index Manager (`indexManager.js`)

- **`load()`**: Read `data/index.json`. If missing, create empty index.
- **`has(url)`**: Check if a PDF URL has already been downloaded.
- **`add(url, metadata)`**: Add entry + atomic write to disk.
- **`getAllFiles()`**: Return all `localFile` paths (for PDF merger fallback).
- **`getDiscoveredPages(section)`**: Return cached list of known episodes/classes.
- **`addDiscoveredPage(section, slug)`**: Add a single slug to the discovered pages cache + write to disk. Called after each episode is processed during crawl (crash-safe incremental updates).
- **`isNoTranscript(slug)`**: Check if an episode is in the no-transcript cache and whether the cache entry has expired (> 30 days). If expired, return false so the episode gets re-checked. This handles transcripts being added retroactively.
- **`markNoTranscript(slug)`**: Add episode to no-transcript cache with current timestamp. On the next run after the TTL expires, the episode will be re-fetched to check for a newly added transcript.
- **`getStats()`**: Return counts for summary report.
- **`reset()`**: Clear all entries.

### Step 4: Downloads Page Crawler (`discovery/DownloadsPageCrawler.js`)

- Fetch `bibleproject.com/downloads/` HTML
- Parse with `cheerio`
- Extract all entries: `{ title, category, links: { transcript?, studyNotes? } }`
  - Find all `<a>` tags with text "Transcript" → capture `href` (always a cloudfront PDF)
  - Find all `<a>` tags with text "Study Notes" → capture `href` (cloudfront PDF, varying paths)
  - Associate each link with its entry title and accordion section category
- Return array of `{ url, title, category, type, source: 'downloads-page' }`

**Selector strategy to verify at build time:**

- Each accordion section has a heading element with the category name and a count (e.g., "Old Testament Overviews - 41 videos")
- Each entry row contains title text + adjacent `<a>` tags for each resource type
- `<a>` text content matches exactly: "Video", "Poster", "Transcript", "Study Notes"
- All resource links use direct `href` attributes (no onclick handlers)

### Step 5: Podcast Crawler (`discovery/PodcastCrawler.js`)

**Primary path — sitemap:**

1. Fetch `bibleproject.com/sitemap-en.xml`
2. Parse XML, extract all URLs matching `/podcasts/{episode-slug}/` (exclude `/series/` and `/shows/`)
3. Compare episode slugs against `discoveredPages.podcast-episodes` and `discoveredPages.podcast-episodes-no-transcript` (respecting 30-day TTL on no-transcript cache)
4. For each new/uncached episode slug:
   a. Fetch the episode page
   b. Parse HTML, find `<a>` where `href` contains `cloudfront.net` and ends in `.pdf`
   c. If found → add `{ url, title, category, type: 'transcript', source: 'podcast' }` to results
   d. If not found → call `indexManager.markNoTranscript(slug)`
   e. Call `indexManager.addDiscoveredPage('podcast-episodes', slug)` (crash-safe checkpoint)
   f. Rate limit: 500ms delay between episode page fetches

**Fallback path — crawl (if sitemap returns 404 or doesn't contain podcast URLs):**

1. For each show slug in config, fetch `/podcasts/shows/{show}/?tab=series`
2. Extract all `/podcasts/series/{slug}/` links (all render statically)
3. For each series, fetch the series page, extract all `/podcasts/{episode-slug}/` links
4. Continue with step 4 above for each episode

**Return:** Array of `{ url, title, category: 'podcasts/{series-slug}', type: 'transcript', source: 'podcast' }`

### Step 6: Classroom Crawler (`discovery/ClassroomCrawler.js`)

- Fetch `/classroom/` (or `/classroom/home`)
- Parse HTML, extract all `<a href="/classroom/{slug}">` links (filter out `/sessions/`, `/notebook`, `/overview`, `/downloads`, `/home`)
- Compare slugs against `discoveredPages.classroom-classes`
- For each class slug, construct PDF URLs and validate with HEAD requests:
  - `https://documents.bibleproject.com/classroom/teacher-notes/{slug}-teacher-notes.pdf` → HEAD → 200? add to results
  - `https://documents.bibleproject.com/classroom/instructor-translation/{slug}-instructor-translation.pdf` → HEAD → 200? add to results
  - 404 or other error → skip gracefully, log
- Update `discoveredPages.classroom-classes`
- Return array of `{ url, title, category: 'classroom/{type}', type, source: 'classroom' }`

### Step 7: Input parsing

- **`parseTextFile.js`**: One URL per line, skip blanks/comments (`#`).
- **`parseCsv.js`**: CSV with `url` column + optional `category`, `type`.

### Step 8: URL router (for input file mode)

- Classify input URLs by pattern matching:
  - `bibleproject.com/downloads/` → `DownloadsPageCrawler` (full crawl of that page)
  - `bibleproject.com/podcasts/{slug}/` → `PodcastScraper` (single episode scrape)
  - `bibleproject.com/classroom/{slug}/downloads` or `bibleproject.com/classroom/{slug}` → `ClassroomCrawler` (single class)
  - `d1bsmz3sdihplr.cloudfront.net/*` or `documents.bibleproject.com/*` → `DirectDownloader`
  - Unknown → log warning, skip

### Step 9: Download engine (`downloader.js`)

- Use `axios` with `responseType: 'stream'` for memory-efficient downloading
- Features:
  - **Retry logic**: 3 attempts with exponential backoff (1s, 2s, 4s)
  - **Skip existing**: Index check + verify file on disk (re-download if file missing)
  - **Progress bar**: `cli-progress` for download progress
  - **Rate limiting**: `p-limit` for max 3 concurrent downloads
  - **Error handling**: Log failures, continue with remaining
  - **Filename sanitization**: Replace illegal characters, handle URL-encoded names
- After success: `indexManager.add()` immediately

### Step 10: PDF Merger (`pdfMerger.js`)

- Uses `pdf-lib` to concatenate PDFs
- **`append(newPdfPaths, combinedPdfPath)`**: Load existing combined PDF (or create new), append new PDFs, save.
- **`buildFromAll(indexManager, combinedPdfPath)`**: Fallback if combined PDF missing — create from all indexed individual files.
- Handles corrupt PDFs gracefully (log + skip, don't abort merge).

### Step 11: CLI interface (`index.js`)

```
Usage:
  node src/index.js --scrape                   # auto-discover and download everything new
  node src/index.js --scrape --source downloads # only scrape the downloads page
  node src/index.js --scrape --source podcasts  # only scrape podcasts
  node src/index.js --scrape --source classroom # only scrape classroom
  node src/index.js --input urls.txt           # process URLs from text file
  node src/index.js --csv resources.csv        # process URLs from CSV
  node src/index.js --url <single-url>         # process a single URL
  node src/index.js --scrape --input urls.txt  # both modes combined

Options:
  --output <dir>       Override default download directory
  --source <sources>   Comma-separated sources for --scrape: downloads, podcasts, classroom, all (default: all)
  --type <types>       Comma-separated: transcript, study-notes, teacher-notes, instructor-translation, all (default: all PDF types)
  --concurrency <n>    Max simultaneous downloads (default: 3)
  --dry-run            Discover + list what would be downloaded, without downloading
  --force              Ignore index and re-download everything
  --reset-index        Clear the download index before running
  --no-merge           Skip the PDF merge step
  --verbose            Verbose logging
```

### Step 12: Orchestrator flow (in `index.js`)

```
1. Parse CLI args
2. Load index from data/index.json
3. DISCOVERY PHASE — Collect PDF URLs to process:
   a. If --scrape:
      i.   If source includes 'downloads': run DownloadsPageCrawler
      ii.  If source includes 'podcasts': run PodcastCrawler (sitemap → episode pages)
      iii. If source includes 'classroom': run ClassroomCrawler
      iv.  Log crawl summary: "Discovered X total resources (Y new, Z skipped as no-transcript)"
   b. If --input/--csv: parse file → classify URLs via router
   c. If --url: classify single URL
   d. Merge all lists, deduplicate by PDF URL
4. FILTER PHASE:
   - Remove URLs already in index (unless --force)
   - Re-queue if index entry exists but local file is missing on disk
5. If nothing new: print "No new resources found" and exit
6. If --dry-run: print list of URLs that would be downloaded and exit
7. DOWNLOAD PHASE:
   - Download all new URLs via downloader.js (3 concurrent, with progress bar)
   - On each success: indexManager.add(url, metadata)
   - On each failure: log error, continue
8. MERGE PHASE (unless --no-merge):
   - If combined PDF exists: pdfMerger.append(newPdfPaths)
   - If combined PDF is missing: pdfMerger.buildFromAll(indexManager)
9. SUMMARY:
   - Crawl: pages fetched, resources discovered, episodes with no transcript
   - Downloads: new, skipped (indexed), failed
   - Index: total entries
   - Combined PDF: path, total pages, file size
10. Save log to logs/scrape-YYYY-MM-DD.log
```

### Step 13: Logging and reporting

- `winston` for structured logging to console + file
- Log levels: info (default), debug (with --verbose)
- Key events to log:
  - Crawl start/end per source tree
  - Each episode found with/without transcript
  - Each download start/success/failure/skip
  - PDF merge result
- Summary format at completion:
  ```
  === Scrape Complete ===
  Crawl:      585 pages fetched, 575 resources discovered (423 new, 152 already indexed)
  Downloads:  423 succeeded, 0 failed
  Index:      575 total entries
  Combined:   downloads/bible-resources-combined.pdf (4,230 pages, 187 MB)
  Log:        logs/scrape-2026-04-01.log
  ```

### Step 14: Testing and verification

- `--scrape --dry-run` to verify full discovery (expect ~575 total across all sources)
- `--scrape --source downloads --dry-run` to verify downloads page extraction (~150-200 PDFs)
- `--scrape --source podcasts --dry-run` to verify sitemap-based podcast crawl (~400-500 transcripts from 633 episodes)
- `--scrape --source classroom --dry-run` to verify classroom discovery (~20-25 PDFs from 15 classes)
- Run `--scrape` once to download everything, then immediately again to verify the index prevents re-downloads and the crawl checkpoint means minimal re-fetching
- Delete one individual PDF and re-run to verify re-download
- Verify combined PDF opens correctly
- Test `--input` with a text file containing a mix of URL types
- Verify graceful handling: episode with no transcript (skipped), classroom with no instructor translation (404 handled), corrupt PDF (logged + skipped during merge)
- Test sitemap fallback by temporarily pointing config to a bad sitemap URL

---

## Performance Estimates

| Source              | Pages to Fetch                          | Expected PDFs                    | Crawl Time (500ms delay)           |
| ------------------- | --------------------------------------- | -------------------------------- | ---------------------------------- |
| Downloads page      | 1                                       | ~200 (transcripts + study notes) | Instant                            |
| Sitemap             | 1 (XML)                                 | —                                | Instant                            |
| Podcast episodes    | ~633 (only new ones on subsequent runs) | ~400-500 transcripts             | ~5-6 min (first run)               |
| Classroom           | 1 + ~30 HEAD requests                   | ~20-25                           | ~15 sec                            |
| **Total first run** | **~665 page fetches**                   | **~625-725 PDFs**                | **~6 min crawl + ~5 min download** |

**Subsequent runs:** The sitemap is re-fetched (1 request), diffed against `discoveredPages.podcast-episodes` to find new episode slugs. Only new episodes require page fetches. Typically 0-5 new episodes per week → a few seconds of crawl time.

---

## Key Decisions

| Decision                | Choice                                                 | Rationale                                                                                                 |
| ----------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Language                | Node.js                                                | User is more familiar with Node; `cheerio` is excellent for HTML parsing                                  |
| HTTP client             | `axios`                                                | Mature, supports streams, interceptors for retries                                                        |
| HTML parser             | `cheerio`                                              | jQuery-like API, fast, no browser needed (all content is static HTML)                                     |
| XML parser              | `cheerio` (XML mode)                                   | Same library handles both HTML and XML, simplifying deps                                                  |
| No browser automation   | Correct                                                | All download links are plain `<a href>` or predictable URL patterns — no JS execution needed              |
| Podcast discovery       | Sitemap (primary) with series crawl fallback           | Sitemap reduces ~553 page fetches to 1 XML fetch; fallback ensures resilience if sitemap changes          |
| Classroom PDF URLs      | Construct from slug pattern + HEAD validate            | Avoids JS execution; predictable URL patterns confirmed for both teacher-notes and instructor-translation |
| No-transcript cache TTL | 30 days                                                | Balances avoiding redundant fetches with catching retroactively-added transcripts                         |
| Crawl checkpoints       | Write to index after each episode                      | If crawl dies at episode 300/633, next run picks up from 301                                              |
| Rate limiting           | 500ms between page fetches, 3 concurrent PDF downloads | Respectful to BibleProject servers                                                                        |
| Study Notes extraction  | From HTML (not URL pattern)                            | URL paths are inconsistent — must be scraped from the page                                                |
| Cross-source dedup      | By PDF URL                                             | Same PDF can be discovered via multiple source trees                                                      |
| Index format            | JSON                                                   | Simple, human-readable, easy to debug; no database dependency                                             |
| Index writes            | After each download                                    | Crash-safe: completed downloads are always tracked                                                        |
| PDF merge strategy      | Append new PDFs to existing combined file              | Fast; fallback rebuild if combined file missing                                                           |
| PDF library             | `pdf-lib`                                              | Pure JS, no native deps, works on Windows/Mac/Linux                                                       |

---

## Dependencies

```json
{
  "dependencies": {
    "axios": "^1.7.0",
    "cheerio": "^1.0.0",
    "csv-parse": "^5.5.0",
    "cli-progress": "^3.12.0",
    "pdf-lib": "^1.17.1",
    "winston": "^3.11.0",
    "p-limit": "^5.0.0",
    "yargs": "^17.7.0"
  }
}
```
