import axios from 'axios';
import { delay } from './rateLimit.js';

/**
 * @param {object} options
 * @param {string} options.userAgent
 * @param {number} [options.retries]
 * @param {number[]} [options.backoffMs]
 * @param {number} [options.requestDelayMs] delay between page fetches (after each request)
 */
export function createFetcher(options) {
  const {
    userAgent,
    retries = 3,
    backoffMs = [1000, 2000, 4000],
    requestDelayMs = 0,
  } = options;

  /** @type {Map<string, string>} */
  const cache = new Map();

  let lastRequestEnd = 0;

  const client = axios.create({
    headers: {
      'User-Agent': userAgent,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    timeout: 60000,
    validateStatus: (s) => s >= 200 && s < 400,
  });

  /**
   * @param {string} url
   * @param {import('axios').AxiosRequestConfig} [reqConfig]
   * @returns {Promise<string>}
   */
  async function getText(url, reqConfig = {}) {
    const cached = cache.get(url);
    if (cached !== undefined) return cached;

    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        if (requestDelayMs > 0) {
          const wait = Math.max(0, lastRequestEnd + requestDelayMs - Date.now());
          if (wait > 0) await delay(wait);
        }
        const res = await client.get(url, {
          responseType: 'text',
          ...reqConfig,
        });
        lastRequestEnd = Date.now();
        const data = typeof res.data === 'string' ? res.data : String(res.data ?? '');
        cache.set(url, data);
        return data;
      } catch (e) {
        lastErr = e;
        if (attempt < retries) {
          const wait = backoffMs[attempt] ?? backoffMs[backoffMs.length - 1];
          await delay(wait);
        }
      }
    }
    throw lastErr;
  }

  /**
   * @param {string} url
   * @returns {Promise<number>} HTTP status
   */
  async function headStatus(url) {
    if (requestDelayMs > 0) {
      const wait = Math.max(0, lastRequestEnd + requestDelayMs - Date.now());
      if (wait > 0) await delay(wait);
    }
    const res = await client.head(url, { validateStatus: () => true });
    lastRequestEnd = Date.now();
    return res.status;
  }

  /**
   * @param {string} url
   */
  function invalidate(url) {
    cache.delete(url);
  }

  function clearCache() {
    cache.clear();
  }

  return { getText, headStatus, invalidate, clearCache, axios: client };
}
