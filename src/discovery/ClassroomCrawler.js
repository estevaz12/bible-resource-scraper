import * as cheerio from 'cheerio';

/**
 * @typedef {{ url: string, title: string, category: string, type: string, source: 'classroom' }} ClassroomItem
 */

const SKIP_SEGMENTS = new Set([
  'sessions',
  'notebook',
  'overview',
  'downloads',
  'home',
  '',
]);

/**
 * @param {string} html
 * @returns {string[]}
 */
export function parseClassroomSlugs(html) {
  const $ = cheerio.load(html);
  /** @type {Set<string>} */
  const slugs = new Set();
  $('a[href*="/classroom/"]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    try {
      const u = new URL(href, 'https://bibleproject.com');
      const parts = u.pathname.replace(/\/$/, '').split('/').filter(Boolean);
      if (parts[0] !== 'classroom') return;
      const slug = parts[1];
      if (!slug || SKIP_SEGMENTS.has(slug)) return;
      slugs.add(slug);
    } catch {
      /* ignore */
    }
  });
  return [...slugs];
}

/**
 * @param {object} ctx
 * @param {{ getText: (url: string) => Promise<string>, headStatus: (url: string) => Promise<number> }} ctx.fetcher
 * @param {string} ctx.classroomUrl
 * @param {string} ctx.documentsBase
 * @param {ReturnType<import('../indexManager.js').createIndexManager>} ctx.indexManager
 * @param {(s: string) => void} [ctx.log]
 * @param {boolean} [ctx.mutateIndex]
 */
export async function crawlClassroom(ctx) {
  const {
    fetcher,
    classroomUrl,
    documentsBase,
    indexManager,
    log = () => {},
    mutateIndex = true,
  } = ctx;

  const html = await fetcher.getText(classroomUrl);
  const allSlugs = parseClassroomSlugs(html);
  const known = new Set(
    /** @type {string[]} */ (indexManager.getDiscoveredPages('classroom-classes')),
  );

  /** @type {ClassroomItem[]} */
  const discovered = [];
  let headRequests = 0;

  for (const slug of allSlugs) {
    const isNew = !known.has(slug);
    if (!isNew) {
      continue;
    }

    const teacherUrl = `${documentsBase}/classroom/teacher-notes/${slug}-teacher-notes.pdf`;
    const instructorUrl = `${documentsBase}/classroom/instructor-translation/${slug}-instructor-translation.pdf`;

    let tStatus = 0;
    let iStatus = 0;
    try {
      tStatus = await fetcher.headStatus(teacherUrl);
      headRequests += 1;
    } catch (e) {
      log(`HEAD failed ${teacherUrl}: ${e}`);
    }
    try {
      iStatus = await fetcher.headStatus(instructorUrl);
      headRequests += 1;
    } catch (e) {
      log(`HEAD failed ${instructorUrl}: ${e}`);
    }

    if (tStatus === 200) {
      discovered.push({
        url: teacherUrl,
        title: `${slug} — Teacher Notes`,
        category: `classroom/teacher-notes`,
        type: 'teacher-notes',
        source: 'classroom',
      });
    }
    if (iStatus === 200) {
      discovered.push({
        url: instructorUrl,
        title: `${slug} — Instructor Translation`,
        category: `classroom/instructor-translation`,
        type: 'instructor-translation',
        source: 'classroom',
      });
    }

    if (mutateIndex) {
      await indexManager.addDiscoveredPage('classroom-classes', slug);
    }
    known.add(slug);
  }

  return {
    discovered,
    stats: {
      classesSeen: allSlugs.length,
      pagesFetched: 1 + headRequests,
    },
  };
}

/**
 * @param {string} slug
 * @param {{ headStatus: (url: string) => Promise<number> }} fetcher
 * @param {string} documentsBase
 */
export async function discoverClassroomForSlug(slug, fetcher, documentsBase) {
  const teacherUrl = `${documentsBase}/classroom/teacher-notes/${slug}-teacher-notes.pdf`;
  const instructorUrl = `${documentsBase}/classroom/instructor-translation/${slug}-instructor-translation.pdf`;
  /** @type {{ url: string, title: string, category: string, type: string, source: 'classroom' }[]} */
  const discovered = [];
  const tStatus = await fetcher.headStatus(teacherUrl);
  const iStatus = await fetcher.headStatus(instructorUrl);
  if (tStatus === 200) {
    discovered.push({
      url: teacherUrl,
      title: `${slug} — Teacher Notes`,
      category: `classroom/teacher-notes`,
      type: 'teacher-notes',
      source: 'classroom',
    });
  }
  if (iStatus === 200) {
    discovered.push({
      url: instructorUrl,
      title: `${slug} — Instructor Translation`,
      category: `classroom/instructor-translation`,
      type: 'instructor-translation',
      source: 'classroom',
    });
  }
  return discovered;
}
