/**
 * @param {string} url
 * @returns {boolean}
 */
export function isDirectPdfUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.includes('cloudfront.net') || host === 'documents.bibleproject.com') {
      return u.pathname.toLowerCase().endsWith('.pdf');
    }
    return false;
  } catch {
    return false;
  }
}
