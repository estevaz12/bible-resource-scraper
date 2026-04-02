import fs from 'node:fs/promises';
import path from 'node:path';

/** @typedef {{ localFile: string | null, title: string, category: string, type: string, source: string, downloadedAt: string, fileSize: number }} IndexEntry */

/** @typedef {Record<string, IndexEntry>} Entries */

/**
 * @param {string} indexPath
 * @param {{ noTranscriptTtlDays?: number }} [opts]
 */
export function createIndexManager(indexPath, opts = {}) {
  const ttlDays = opts.noTranscriptTtlDays ?? 30;
  const ttlMs = ttlDays * 24 * 60 * 60 * 1000;

  /** @type {{ version: number, lastRun?: string, entries: Entries, discoveredPages: Record<string, unknown> }} */
  let state = {
    version: 1,
    entries: {},
    discoveredPages: {
      'podcast-episodes': [],
      'podcast-episodes-no-transcript': {},
      'classroom-classes': [],
    },
  };

  async function load() {
    try {
      const raw = await fs.readFile(indexPath, 'utf8');
      const parsed = JSON.parse(raw);
      state.version = parsed.version ?? 1;
      state.lastRun = parsed.lastRun;
      state.entries = parsed.entries ?? {};
      state.discoveredPages = normalizeDiscoveredPages(parsed.discoveredPages ?? {});
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT') {
        state = {
          version: 1,
          entries: {},
          discoveredPages: {
            'podcast-episodes': [],
            'podcast-episodes-no-transcript': {},
            'classroom-classes': [],
          },
        };
        return;
      }
      throw e;
    }
  }

  /**
   * @param {Record<string, unknown>} dp
   */
  function normalizeDiscoveredPages(dp) {
    const episodes = Array.isArray(dp['podcast-episodes'])
      ? [...dp['podcast-episodes']]
      : [];
    let noTr = dp['podcast-episodes-no-transcript'];
    if (Array.isArray(noTr)) {
      const o = {};
      const now = new Date().toISOString();
      for (const slug of noTr) o[slug] = now;
      noTr = o;
    } else if (!noTr || typeof noTr !== 'object') {
      noTr = {};
    }
    const noTranscriptMap = /** @type {Record<string, string>} */ (noTr);
    const classes = Array.isArray(dp['classroom-classes'])
      ? [...dp['classroom-classes']]
      : [];
    return {
      'podcast-episodes': episodes,
      'podcast-episodes-no-transcript': { ...noTranscriptMap },
      'classroom-classes': classes,
    };
  }

  async function save() {
    const dir = path.dirname(indexPath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${indexPath}.${process.pid}.tmp`;
    state.lastRun = new Date().toISOString();
    const body = JSON.stringify(
      {
        version: state.version,
        lastRun: state.lastRun,
        entries: state.entries,
        discoveredPages: state.discoveredPages,
      },
      null,
      2,
    );
    await fs.writeFile(tmp, body, 'utf8');
    await fs.rename(tmp, indexPath);
  }

  /** @param {string} url */
  function has(url) {
    return Object.prototype.hasOwnProperty.call(state.entries, url);
  }

  /**
   * @param {string} url
   * @param {Omit<IndexEntry, 'downloadedAt'> & { downloadedAt?: string }} meta
   */
  async function add(url, meta) {
    const downloadedAt = meta.downloadedAt ?? new Date().toISOString();
    state.entries[url] = {
      ...meta,
      downloadedAt,
    };
    await save();
  }

  function getAllFiles() {
    return Object.values(state.entries)
      .map((e) => e.localFile)
      .filter((f) => typeof f === 'string' && f.length > 0);
  }

  /**
   * @param {string} url
   * @param {Partial<IndexEntry>} partial
   */
  async function updateEntry(url, partial) {
    const cur = state.entries[url];
    if (!cur) {
      throw new Error(`updateEntry: unknown URL ${url}`);
    }
    state.entries[url] = { ...cur, ...partial };
    await save();
  }

  /**
   * @param {Array<[string, Partial<IndexEntry>]>} pairs
   */
  async function patchEntries(pairs) {
    for (const [url, partial] of pairs) {
      const cur = state.entries[url];
      if (!cur) {
        throw new Error(`patchEntries: unknown URL ${url}`);
      }
      state.entries[url] = { ...cur, ...partial };
    }
    if (pairs.length > 0) {
      await save();
    }
  }

  /** @param {string} section */
  function getDiscoveredPages(section) {
    const v = state.discoveredPages[section];
    if (section === 'podcast-episodes-no-transcript') {
      return typeof v === 'object' && v !== null && !Array.isArray(v)
        ? /** @type {Record<string, string>} */ (v)
        : {};
    }
    return Array.isArray(v) ? [...v] : [];
  }

  /**
   * @param {'podcast-episodes'|'classroom-classes'} section
   * @param {string} slug
   */
  async function addDiscoveredPage(section, slug) {
    const arr = state.discoveredPages[section];
    if (!Array.isArray(arr)) return;
    if (!arr.includes(slug)) {
      arr.push(slug);
    }
    await save();
  }

  /** @param {string} slug */
  async function markNoTranscript(slug) {
    const o = /** @type {Record<string, string>} */ (
      state.discoveredPages['podcast-episodes-no-transcript']
    );
    o[slug] = new Date().toISOString();
    await save();
  }

  /** @param {string} slug */
  function isNoTranscript(slug) {
    const o = /** @type {Record<string, string>} */ (
      state.discoveredPages['podcast-episodes-no-transcript'] ?? {}
    );
    const t = o[slug];
    if (!t) return false;
    const marked = new Date(t).getTime();
    if (Number.isNaN(marked)) return false;
    return Date.now() - marked < ttlMs;
  }

  /** @param {string} slug */
  async function clearNoTranscript(slug) {
    const o = /** @type {Record<string, string>} */ (
      state.discoveredPages['podcast-episodes-no-transcript']
    );
    delete o[slug];
    await save();
  }

  function getStats() {
    return {
      entryCount: Object.keys(state.entries).length,
      podcastEpisodes: /** @type {string[]} */ (
        state.discoveredPages['podcast-episodes'] ?? []
      ).length,
    };
  }

  async function reset() {
    state.entries = {};
    state.discoveredPages = {
      'podcast-episodes': [],
      'podcast-episodes-no-transcript': {},
      'classroom-classes': [],
    };
    await save();
  }

  function getState() {
    return state;
  }

  /** @param {string} url */
  function getEntry(url) {
    return state.entries[url];
  }

  return {
    load,
    save,
    has,
    add,
    getAllFiles,
    getDiscoveredPages,
    addDiscoveredPage,
    markNoTranscript,
    isNoTranscript,
    clearNoTranscript,
    getStats,
    reset,
    getState,
    getEntry,
    updateEntry,
    patchEntries,
  };
}
