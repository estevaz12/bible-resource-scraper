/**
 * @param {string} name
 * @returns {string}
 */
export function sanitizeFilename(name) {
  if (!name || typeof name !== 'string') return 'file';
  let s = name.normalize('NFKC').trim();
  // Strip Windows-forbidden and control chars (intentional \x00-\x1f range).
  // eslint-disable-next-line no-control-regex -- strip ASCII control codes from filenames
  s = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
  s = s.replace(/\s+/g, '-');
  s = s.replace(/-+/g, '-');
  s = s.replace(/^-+|-+$/g, '');
  if (!s) return 'file';
  if (s.length > 200) s = s.slice(0, 200);
  return s.toLowerCase();
}
