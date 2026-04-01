# Agent notes

## Quick validation

After any code change, run the full local gate (same as CI):

```bash
npm install
npm run validate
```

`validate` runs ESLint, Prettier `--check`, `tsc --noEmit` (see `tsconfig.json`), and the Node test suite. Husky runs `lint-staged` on pre-commit when hooks are installed (`npm install` runs `prepare`).

## Commands

| Command                 | Purpose                                         |
| ----------------------- | ----------------------------------------------- |
| `npm test`              | Unit tests (`node --test test/**/*.test.js`)    |
| `npm run lint`          | ESLint (flat config: `eslint.config.js`)        |
| `npm run format`        | Prettier write                                  |
| `npm run format:check`  | Prettier check only                             |
| `npm run test:coverage` | Coverage via `c8`                               |
| `npm start`             | Prints CLI help (`--help`)                      |
| `npm run build`         | Alias for `npm run validate`                    |
| `npm run typecheck`     | `tsc --noEmit` (JS + JSDoc via `tsconfig.json`) |

## Layout

- `src/index.js` — CLI entry and orchestration
- `src/cli.js` — yargs parsing
- `src/config.js` — defaults and paths
- `test/` — `node:test` suites; fixtures under `test/fixtures/`
- `input/` — sample `urls.txt` and `resources.csv` for `--input` / `--csv`

## Conventions

- ESM only (`"type": "module"`).
- Prefer dependency injection for HTTP in crawlers (see tests).
- Do not commit secrets; there is no required `.env` for default runs.
