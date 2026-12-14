# AGENTS.md

Guidance for AI coding agents working in this repository. Human-facing usage docs live in [README.md](README.md).

## What this is

`stoobly` on npm: a TypeScript client for [stoobly-agent](https://github.com/Stoobly/stoobly-agent). It adds `X-Stoobly-*` headers (scenario, session, intercept mode, record/mock/test policies, etc.) to outgoing requests so the agent can record or mock them.

- `Interceptor` patches the browser's `fetch` and `XMLHttpRequest.prototype.open`.
- `Cypress` and `Playwright` subclass it and use each framework's own routing (`cy.intercept`, `page.route` / `context.route`) instead of patching globals.
- `Stoobly` (default export) is the entry point: `interceptor()`, `cypressInterceptor()`, `playwrightInterceptor()`, plus `config` for the agent's HTTP API.

## Layout

```
src/
  stoobly.ts              Package entry (default export Stoobly)
  constants/              Header names, intercept modes/policies, defaults (exported as "stoobly/constants")
  types/                  Public types, e.g. InterceptorSettings (exported as "stoobly/types")
  core/
    interceptor.ts        Base class: fluent with*() setters, apply/enable/disable/clear, fetch/XHR patching
    cypress.ts            Cypress adapter
    playwright.ts         Playwright adapter (page/context routing)
    request-sequence-id.ts
    http/                 Axios-based client for the agent API
  models/config/          Agent config and scenario resources
  utils/                  Scenario-name and test-framework detection helpers
  **/__tests__/*.spec.ts  Jest unit tests, next to the code they cover
e2e/
  server.js               Express test server on http://localhost:3000 (echoes request headers)
  cypress/, playwright/   E2E specs; fixtures import the built dist/ output
  cypress.config.mjs, playwright.config.ts
dist/                     Rollup output (ESM, CJS, .d.ts). Generated, gitignored
docs/                     TypeDoc output. Generated, gitignored
```

Path aliases `@constants/*`, `@core/*`, `@models/*` are defined in `tsconfig.json` and mapped for Jest and the Cypress webpack preprocessor.

## Setup and commands

Node `>=20` (CI runs 20, 22, 24 and 26). Use `npm ci`.

| Task | Command |
| --- | --- |
| Unit tests (Jest, jsdom) | `npm test` |
| Single unit test file | `npx jest src/core/__tests__/playwright.spec.ts` |
| Type check | `npx tsc -p .` (`noEmit` is set) |
| Build `dist/` | `npm run build` |
| API docs | `npx typedoc` (writes `docs/`) |
| Playwright e2e | `npx playwright install` once, then `npm run test:playwright` |
| Cypress e2e | `npm run test:cypress` |

Notes:

- The e2e scripts build first, start `e2e/server.js`, then run the suite. E2E fixtures import from `dist/`, so rebuild after changing `src/` if you run `test:playwright:run` or `test:cypress:run` directly.
- To run one e2e file against a running server: `npm run test-server` in one shell, then `npm run test:playwright:run -- interceptor` or `npm run test:cypress:run -- --spec e2e/cypress/interceptor.spec.js`.
- Intercept-mode e2e specs read `STOOBLY_INTERCEPT_MODE` (`develop`, `mock`, `record`, `test`). CI runs `intercept-mode-env` (Playwright) and `intercept-mode.spec.js` (Cypress) with it set.
- In Playwright specs that call `fetch`/XHR inside the page, navigate to a JSON route on the test server first (e.g. `/headers`). Express 404 pages send a strict CSP that blocks in-page requests.

### Linting

ESLint + Prettier (`.eslintrc.js`, `.prettierrc`: single quotes, no bracket spacing, ES5 trailing commas). The existing code is not lint-clean, and `npm run lint` runs `--fix` over all of `src` (and a `./test` path that does not exist), so it rewrites unrelated files. Lint only the files you change:

```
npx eslint --ext .js,.ts <changed files>
```

Lint is not a CI gate; tests and the build are.

## Conventions

- TypeScript strict mode. Keep public types in `src/types/` and constants in `src/constants/`; anything exported from those entry points is public API.
- Settings setters on `Interceptor` follow the fluent `withXxx(value?)` pattern and return `this`. Passing `undefined` clears the setting. Precedence is: settings passed to `apply()`/`enable()`, then fluent setters, then constructor settings (see `withSettings()`). When adding a setting, update `InterceptorSettings`, `withSettings()`, the header constant, and the README.
- Header names live in `src/constants/custom_headers.ts`; don't hard-code `X-Stoobly-*` strings elsewhere.
- Behavior that differs between plain, Cypress and Playwright interception belongs in the subclass's `decorate()` / `restore()` overrides.
- Add or update Jest tests in the nearest `__tests__/` folder for every behavior change. Add e2e coverage in both `e2e/cypress/` and `e2e/playwright/` when the change affects real request interception.
- Do not commit `dist/`, `docs/`, or local test configs.

## Branches and pull requests

- Open or reference a GitHub issue first. Name branches `<issue-number>-<short-slug>`, e.g. `113-fetch-preserve-app-headers`.
- PRs target `main` and should link the issue (`Fixes #123`). Keep descriptions short: a summary and a few bullets.
- `main` is protected: changes land through PRs and a merge queue with squash merges. The required check is **Tests passed** (`.github/workflows/ci-tests.yaml`), which runs unit, Playwright and Cypress suites on every supported Node version. PRs that only touch Markdown or workflow YAML skip the test matrix but still report the check.
- Label PRs `feature`/`enhancement`, `fix`/`bug`, or `chore` so release-drafter files them correctly; `major`/`minor`/`patch` labels drive the next version (default patch).

## Releases

1. Bump the version on `main` with `npm version <patch|minor|major>` (creates the commit and tag).
2. Push the commit and the tag (`X.Y.Z` or `vX.Y.Z`). `publish-npm.yaml` runs tests, checks the tag matches `package.json`, and runs `npm publish --provenance`.
3. Publish the matching release-drafter draft on GitHub.

Docs are rebuilt with TypeDoc and deployed to GitHub Pages on every push to `main` (`docs.yaml`).

Agents should not bump versions, push tags or publish unless explicitly asked.
