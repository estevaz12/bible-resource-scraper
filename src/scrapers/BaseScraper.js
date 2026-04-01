/**
 * @param {string} html
 * @param {(href: string) => boolean} predicate
 * @returns {string[]}
 */
export function findPdfLinks(html, predicate) {
  const re = /<a[^>]+href=["']([^"']+)["']/gi;
  const out = [];
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1];
    if (predicate(href)) out.push(href);
  }
  return out;
}
