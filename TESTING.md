# Running the test suite

Use `npm run generate:api-types` to regenerate the separate OpenAPI type file. Use the hand-written models for frontend-specific types and validate generic response envelopes at runtime.

For the handover reports, download the live spec to `test-suite-results/handover-openapi-live.json`, set `HARGLIM_OPENAPI_PATH` and `HARGLIM_INVENTORY_PATH` to that spec and `test-suite-results/handover-inventory.json`, then run `node tools/release-inventory.mjs` and `node tools/handover-report.mjs`. The handover HTML dashboard is separate from the existing generated reports.

The local Chromium tests under `tests-e2e/handover.spec.ts` intercept browser APIs for terms, metrics, readiness, courier capabilities and payment decisions. Mutations that a case exercises use synthetic records. Use the separate production read evidence and authorized staging workflows to verify actual persistence.

The current [frontend/API report](api-audit/frontend-api-report.html) pairs the contract inventory with validation results. Regenerate with `node tools/release-inventory.mjs` and `node tools/frontend-report.mjs` after checks finish. Contract examples are omitted from that report: JSON schemas describe types and required fields without fabricated business values.

The generators use the checked-in contract by default. For an audit of the deployed contract, download [Swagger JSON](https://harglimpublish-backend.onrender.com/api/docs.json) into `test-suite-results/openapi-live.json` and set `HARGLIM_OPENAPI_PATH` to that file before running both generators. Set `HARGLIM_INVENTORY_PATH` to a separate output path when preserving existing inventory changes.

Unit tests run in isolated Node workers. Authentication and cart persistence use Node's native Web Storage API with the test-only flags configured in `vitest.config.mts`. The backing file stays under ignored `test-suite-results/`. Isolated response-handling tests use a synthetic Axios adapter or mock the client read and write calls. Node 22.13 supports these flags. [Node.js CLI reference](https://nodejs.org/download/release/v22.13.0/docs/api/cli.html#--experimental-webstorage)

Use Node.js 22.13 or newer (the production build uses Node 22). Install dependencies with `npm ci`, then install the browser once with `npx playwright install chromium`. Reinstall Chromium after a Playwright upgrade. Vitest uses the ESM `vitest.config.mts` configuration.

Create the Git-ignored `.env.test.local` with `E2E_AUTHOR_EMAIL` and `E2E_AUTHOR_PASSWORD` for a real author test account. Set `E2E_READER_EMAIL` and `E2E_READER_PASSWORD` for the reader account sweep, and `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` for authenticated admin coverage. Use a reader who has neither author nor admin access. Never commit this file or put credentials in `NEXT_PUBLIC_*` variables.

## Local production verification

Use Node 26 for this verification suite and install the pinned dependencies and Chromium.

```sh
npm ci
npx playwright install chromium
npm run test:all
```

The master command starts a loopback fixture on port 3766 and a production frontend on port 3770. It runs Vitest with coverage, ESLint, a production build, TypeScript, and the local Playwright specs. The browser stage runs the 69-route request and responsive audit, representative axe checks and mobile Lighthouse. Both ports need to be free. Fixture approval, rejection, checkout and UTR operations remain on the workstation. The fixture server rejects unhandled write requests.

Generated evidence is in `test-suite-results/`. The step status is in `summary.json`, the Playwright test cases in `browser.json`, the route trace in `production-final-requests.json`, the coverage summary in `coverage/coverage-summary.json` and the lab metrics in `lighthouse-mobile.json`. Use a fresh `npm run test:all` after application changes. A verification build uses the fixture API URL. Run the normal release build with the deployment configuration for promotion.

Individual commands

```sh
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run test:e2e -- --list --reporter=list
npm audit --omit=dev --audit-level=high
npm run test:load -- --plan
```

Live integration and the staging matrix below are separate. For a public read-only smoke against the already deployed website, set `PLAYWRIGHT_EXTERNAL_SERVER=1` and `PLAYWRIGHT_BASE_URL=https://harglimpublishers.com`, then limit the test selection to the public read cases in the relevant specs. For real authenticated tests use approved test accounts in the ignored environment file and verify the candidate against an authorized staging API.

For load tests set `HARGLIM_STAGING_AUTHORIZED=1`, `HARGLIM_STAGING_URL`, and the approved `HARGLIM_STAGING_MAX_USERS`. The default stage is 10 users. Set `HARGLIM_STAGING_BOOK_SLUG` to a valid staging book for its detail workload. Set `HARGLIM_STAGING_API_URL` with an isolated Reader or Author token to enable protected reads. An optional `HARGLIM_STAGING_READER_ID` includes the reader order list. The script uses GETs, prevents redirects, and stops escalation on a 429 or excessive errors. Production hostnames are rejected.

## Website acceptance suite

| Area | Automated entry point | What to verify |
| --- | --- | --- |
| Public pages and storefront | `navigation.spec.ts`, `mobile-design.spec.ts`, `categories-integration.spec.ts`, `backend-integration.spec.ts` | Homepage and publishing call to action, catalog search and pagination, category relationships, book details without public rating or review widgets, authors, packages, Spotlight, CMS copy, login/register, and redirects. |
| Card movement and transitions | `mobile-design.spec.ts`, `phase-one.spec.ts`, `author-dashboard.spec.ts` | A full-width shelf with six cards at 1280px, native mobile scrolling, manual arrows with defined endpoints, keyboard navigation, mobile swipe, reduced motion, drawer dismissal, focus restoration, and route transitions. |
| Request budget | `request-budget.spec.ts` | Single-browser counts, repeat requests, CORS preflights, response status, and latency to response headers for public navigation and multiple tabs. Browser measurements exclude Next.js server-to-backend requests and are not a capacity test. |
| Reader account | `private-mobile-design.spec.ts`, `phase-one.spec.ts` | Dashboard, personal orders, payments and shipments, wishlist, library, profile, and author application status. Local checkout fixtures cover server totals, address validation, duplicate-click protection, UTR pending and verified states, and order recovery. |
| Author Studio | `author-dashboard.spec.ts`, `private-mobile-design.spec.ts`, `auth-integration.spec.ts` | Assigned titles, dashboard totals, manuscript screens, analytics range, settings, royalty history, CSV, manual statements, settlements, session refresh and logout. |
| Admin | `admin-workspace.spec.ts`, `private-mobile-design.spec.ts`, `backend-integration.spec.ts` | Dashboard, Orders, Payments, Shipments, Inventory, Books, Categories, Packages, Spotlight, Publish Requests, Reviews, CMS, Users, Authors, Applications, Author Access, Manual Royalties, Settlements, and Invoices. Local layout checks cover order scrolling and removed routes. Live browser checks assert the GET request and response for each mapped screen. |
| Failures and accessibility | `reliability.spec.ts`, `security-integration.spec.ts`, `mobile-design.spec.ts`, `private-mobile-design.spec.ts` | Loading, missing records, offline and retry, focus and landmarks, narrow screens, protected routes, session permissions, and private financial response caching. |

Run one group by filename or one role by test title when a full run is unnecessary:

```sh
npm run test:e2e -- tests-e2e/mobile-design.spec.ts --grep "manual homepage shelf|reduced motion"
npm run test:e2e -- tests-e2e/private-mobile-design.spec.ts --grep "reader mobile"
npm run test:e2e -- tests-e2e/private-mobile-design.spec.ts --grep "author mobile"
npm run test:e2e -- tests-e2e/admin-workspace.spec.ts
npm run test:e2e -- tests-e2e/private-mobile-design.spec.ts --grep "admin mobile"
```

### Staging transactions and cross-role verification

Use an isolated staging backend, disposable reader and author accounts, an authorized admin account, test books, and a sandbox or simulated payment record. Point `NEXT_PUBLIC_API_URL` at staging before building the frontend and use separate browser sessions for each role. For each row, record the test record ID, observed HTTP status, persisted values after a fresh GET, and user-visible state after reload. Redact personal data, credentials, payment references, and financial details from evidence.

| Journey | Actions and expected result |
| --- | --- |
| Checkout and payment | Change quantity and address, confirm checkout twice quickly, and submit an invalid then valid UTR. Verify one order with the backend amount and a pending payment. Approve from Admin and check the same order and payment in Reader. On a separate order, reject with a reason and verify the reader sees the correct status and retry action. |
| Shipment and inventory | For the test physical order, check reservations and stock through payment approval, then mark printed, assign a courier and tracking number, and advance shipment status. Verify Reader tracking matches the backend and the ledger records the expected stock movement once. Exercise cancellation using a separate eligible test order. |
| Invoices | Open and download a test invoice in Admin and Reader. Compare the saved invoice number, order reference and total, confirm the PDF opens, and confirm a different account cannot see the test invoice in its own invoice list. |
| Books and categories | Create a test category, assign it to a test book, edit the book and category, change category visibility, and confirm the catalog filter and book detail reflect each saved change. Check category removal is blocked while a book still references it. |
| Packages and publishing | Add, reorder, edit, and archive a staging publishing package. Confirm the Publish page and manuscript form agree. Submit a test manuscript, request changes, resubmit, and approve. Verify the author sees each backend state and the result creates one catalog listing when published. |
| Spotlight and CMS | Upload a supported image, confirm the saved image and thumbnail load, edit the caption and order, then archive it and verify its public visibility. Save a CMS draft value on staging and check Admin readback and the corresponding public page after reload. Simulate an upload or save failure and verify the UI offers recovery. |
| Review moderation | If staging has an existing test review, approve and reject it in Admin and verify persistence through fresh reads. Confirm the public storefront omits ratings, review counts, and submission controls in all states. |
| Users and author access | Submit an application as a reader, review it in Admin, and check the account context, author directory and available dashboard controls after approval. Run a separate rejection case. Exercise grant, revoke and restore using the test account and recheck access after reload. |
| Manual royalties | Enter a dated statement for the test author and compare the saved ID, amount, and line items with Author Studio. Confirm another author cannot see it in their own statements. Void the staging statement and verify the author view updates without creating a settlement. |

Record each case as **Passed**, **Failed**, or **Blocked**. Mark a case blocked when the required staging account, record, or service is missing. Run these staging journeys separately from the read-only browser suite.

## Coverage and external dependencies

Unit tests cover pure author access and publishing rules, dashboard normalization, royalties, cart state, tracking, content parsing, and other shared helpers. They do not replace HTTP responses. Pure helper tests explicitly use the Node environment; browser-state tests use the configured Node Web Storage. Test files remain isolated.

Author browser tests sign in to the real backend and use its genuine author session. Dashboard totals, catalog records, analytics, royalties, CSV export, statements, settings, and mobile navigation are verified against actual API responses. No request interception, synthetic sessions, invented books, or forced server errors are used. Missing author credentials fail the integration run rather than silently substituting fixtures. The admin check is explicitly skipped when no real admin account is configured.

Live-response assertions allow 15 seconds. Author sign-in allows 45 seconds to match the API timeout. Keep live logs, traces and screenshots private. The master fixture runner performs text redaction for its own output and artifacts. Live runs can contain real account and business data.

Browser tests pause five seconds before each case to respect the shared backend's request limit. A page issues several real requests, so this pacing prevents a fast local browser from flooding the live service. HTTP 429 responses still fail the suite; no rate limits or responses are bypassed.

Public backend tests verify actual collection contracts and confirm that home copy and FAQs match `GET /content`. Unpublished CMS sections remain empty; the frontend does not replace missing backend copy with seeded marketing, policy, or publishing data.

Public browser smoke tests exercise the configured backend through read-only navigation: home, catalog, book details, authentication forms, static content, search, cart, and 404 handling. They also verify that protected author, reader, and admin routes redirect signed-out users to login. Book-detail navigation can be skipped when the backend returns no books. Checkout submission, real payments, manuscript uploads, and live admin mutations are not covered by these smoke tests.

Release checks also exercise cross-tab logout, backend rejection of unauthenticated financial reads, author denial at admin endpoints, CMS cache-refresh authorization, bank-account masking, and `Cache-Control: no-store` on financial responses. Public reliability checks cover catalog controls at mobile/tablet/desktop sizes, duplicate control IDs, nested navigation controls, empty search results, slow loading, and offline recovery. Slow/offline checks use Chromium network controls; API responses are never intercepted or invented.

See [PRODUCTION_RELEASE_AUDIT.md](PRODUCTION_RELEASE_AUDIT.md) for dependency findings, the CMS schema/readback contract, the workflow matrix, and outstanding release gates. A passing read-only suite does not certify transactional workflows. Supply a separate staging URL, authorized reader/admin test accounts and explicit permitted mutations before testing payments, orders, manuscripts, payouts, or CMS writes.

Category integration checks additionally compare directory names, catalog slug filters, empty-category pages, missing-category behavior, and admin read permissions against real backend responses. Category identity, parsing, duplicate normalization, and 63-name seed planning have pure unit coverage. Admin mutation scenarios remain pending a test environment; read-only results must not be reported as successful CRUD verification.

Run `node tools/seed-categories.mjs` for a seed preview. Without admin credentials this is explicitly a public-only inventory and cannot detect inactive categories. With locally configured `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD`, the tool verifies admin context and inventories active and inactive records. `--apply` is an explicit write action: it creates missing requested names only, preserves existing IDs, stops before writing on known slug conflicts, and verifies the final list. The user-approved existing `Self Help` record covers the requested `Self-Help` entry while retaining its current name and ID. Other slug conflicts require administrator review. This tool never renames, updates, deletes, or supplies runtime fallback categories.
# Rechecking changed code

`node tools/run-test-suite.mjs --retry-failed --rerun=lint,build` retains the completed unit result while rerunning lint and the production build before failed browser verification. Use this only when previously tested unit modules are unchanged; otherwise rerun the unit step as well. No previous browser failure is treated as a pass.
