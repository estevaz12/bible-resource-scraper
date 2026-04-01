/**
 * @typedef {'downloads-page'|'podcast-episode'|'classroom'|'direct'|'unknown'} RouteKind
 */

/**
 * @param {string} url
 * @returns {RouteKind}
 */
export function classifyUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    if (host.endsWith('bibleproject.com')) {
      if (path.includes('/downloads')) return 'downloads-page';
      const parts = path.replace(/\/$/, '').split('/').filter(Boolean);
      if (
        parts[0] === 'podcasts' &&
        parts.length === 2 &&
        parts[1] !== 'series' &&
        parts[1] !== 'shows'
      ) {
        return 'podcast-episode';
      }
      if (path.includes('/classroom/')) return 'classroom';
    }

    if (host.includes('cloudfront.net') || host === 'documents.bibleproject.com') {
      return 'direct';
    }

    return 'unknown';
  } catch {
    return 'unknown';
  }
}
