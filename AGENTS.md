# AGENTS.md

Guidance for AI coding agents working in this repository. For what the library does and how to use it, see [README.md](README.md).

## Setup and commands

Node `>=20` (CI runs 20, 22, 24 and 26). Install with `npm ci`.

| Task | Command |
| --- | --- |
| Unit tests (Jest, jsdom) | `npm test` |
| Single unit test file | `npx jest src/core/__tests__/playwright.spec.ts` |
| Type check | `npx tsc -p .` (`noEmit` is set) |
| Build `dist/` | `npm run build` |
| Playwright e2e | `npx playwright install` once, then `npm run test:playwright` |
| Cypress e2e | `npm run test:cypress` |

- Unit tests live in `__tests__/` folders next to the code they cover.
- The e2e scripts build first, start the test server (`e2e/server.js`, http://localhost:3000), then run the suite. E2E fixtures import from `dist/`, so rebuild after changing `src/` before running `test:playwright:run` or `test:cypress:run` directly.
- One e2e file against a running server: `npm run test-server` in one shell, then `npm run test:playwright:run -- interceptor` or `npm run test:cypress:run -- --spec e2e/cypress/interceptor.spec.js`.
- Intercept-mode e2e specs read `STOOBLY_INTERCEPT_MODE` (`develop`, `mock`, `record`, `test`).
- In Playwright specs that call `fetch`/XHR inside the page, navigate to a JSON route on the test server first (e.g. `/headers`). Express 404 pages send a strict CSP that blocks in-page requests.

### Linting

ESLint + Prettier (`.eslintrc.js`, `.prettierrc`). `npm run lint` currently fails because it points at a `./test` path that does not exist, and even once fixed it would run `--fix` over all of `src`, which is not lint-clean. Lint only the files you change:

```
npx eslint --ext .js,.ts <changed files>
```

## Before opening a PR

1. `npm test`
2. `npx tsc -p .`
3. `npm run build`
4. The e2e suite for any change to request interception (CI runs both Playwright and Cypress).

## Conventions

- Header names live in `src/constants/custom_headers.ts`; don't hard-code `X-Stoobly-*` strings elsewhere.
- Interceptor settings use fluent `withXxx(value?)` setters that return `this`; passing `undefined` clears the setting. Precedence: settings passed to `apply()`/`enable()`, then fluent setters, then constructor settings (see `withSettings()` in `src/core/interceptor.ts`). A new setting needs the `InterceptorSettings` type, `withSettings()`, the header constant, and a README entry.
- Framework-specific behavior goes in the `decorate()` / `restore()` overrides in `src/core/cypress.ts` and `src/core/playwright.ts`.
- Anything exported from `src/stoobly.ts`, `src/constants/` or `src/types/` is public API.
- Add or update Jest tests for every behavior change, and e2e coverage in both `e2e/cypress/` and `e2e/playwright/` when real request interception changes.

## Branches and CI

- Branches are named `<issue-number>-<short-slug>` and PRs target `main`.
- `main` merges through a merge queue with squash merges. The required check is **Tests passed** (`.github/workflows/ci-tests.yaml`).
- Release-drafter files PRs by label: `feature`/`enhancement`, `fix`/`bugfix`/`bug`, `chore`.

## Don't

- Run `npm run lint` (see Linting above).
- Edit or commit `dist/` or `docs/` (generated).
- Bump versions, push tags, or publish to npm unless asked.
