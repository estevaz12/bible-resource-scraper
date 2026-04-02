import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

/**
 * @param {string[]} argv
 */
export function parseCli(argv) {
  const y = yargs(hideBin(argv))
    .usage('Usage: $0 [options]')
    .option('scrape', {
      type: 'boolean',
      default: false,
      describe: 'Auto-discover all sources',
    })
    .option('source', {
      type: 'string',
      default: 'all',
      describe: 'Comma-separated: downloads, podcasts, classroom, all',
    })
    .option('input', {
      type: 'string',
      describe: 'Text file with one URL per line',
    })
    .option('csv', { type: 'string', describe: 'CSV with url column' })
    .option('url', { type: 'string', describe: 'Single URL to process' })
    .option('output', {
      type: 'string',
      describe: 'Override download root directory',
    })
    .option('type', {
      type: 'string',
      default: 'all',
      describe:
        'Comma-separated: transcript, study-notes, teacher-notes, instructor-translation, all',
    })
    .option('concurrency', { type: 'number', default: 3 })
    .option('dry-run', { type: 'boolean', default: false })
    .option('force', { type: 'boolean', default: false })
    .option('reset-index', { type: 'boolean', default: false })
    .option('no-merge', { type: 'boolean', default: false })
    .option('keep-individual', {
      type: 'boolean',
      default: false,
      describe:
        'Keep per-URL PDFs under downloads/individual (default: delete after merge)',
    })
    .option('verbose', { type: 'boolean', default: false })
    .strict()
    .help();

  const parsed = y.parseSync();

  /**
   * @param {string} s
   */
  function splitCsv(s) {
    return s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  }

  const sources = splitCsv(parsed.source);
  const types = splitCsv(parsed.type);

  const useAllSources = sources.includes('all') || sources.length === 0;

  return {
    scrape: parsed.scrape,
    sources: useAllSources ? ['downloads', 'podcasts', 'classroom'] : sources,
    input: parsed.input,
    csv: parsed.csv,
    url: parsed.url,
    output: parsed.output,
    types: types.includes('all') || types.length === 0 ? ['all'] : types,
    concurrency: parsed.concurrency,
    dryRun: parsed['dry-run'],
    force: parsed.force,
    resetIndex: parsed['reset-index'],
    noMerge: parsed['no-merge'],
    keepIndividual: parsed['keep-individual'],
    verbose: parsed.verbose,
  };
}
