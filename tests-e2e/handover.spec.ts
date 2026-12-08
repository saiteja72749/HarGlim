import { expect, test, type Page } from "@playwright/test";

async function routeFixture(page: Page, role: "admin" | "author", payloads: Record<string, unknown>) {
  const user = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", name: "Fixture account", email: "handover@example.invalid", role, isActive: true };
  await page.addInitScript((value) => localStorage.setItem("auth-storage", JSON.stringify({
    version: 0, state: { user: value, token: "handover-fixture", isAuthenticated: true },
  })), user);
  await page.route((url) => url.pathname.startsWith("/api/") || url.pathname === "/health/ready", async (route) => {
    const request = route.request();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization, content-type",
      "access-control-allow-methods": "GET, OPTIONS",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.method() !== "GET") return route.abort();
    const path = new URL(request.url()).pathname;
    const data = path === "/api/users/me/context"
      ? { user, capabilities: { canAdminister: role === "admin", canPublish: role === "author", canAccessAuthorDashboard: role === "author" } }
      : payloads[path];
    return route.fulfill({ headers, json: { success: true, data: data ?? [] } });
  });
}

test.beforeEach(({ baseURL }) => {
  test.skip(!baseURL || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(baseURL), "Browser fixtures require a local frontend.");
});

const config = { currentVersion: "fixture-v2", effectiveAt: "2026-11-26T00:00:00.000Z", enforcementEnabled: true };

test("author applications send one debounced search and use backend pages", async ({ page }) => {
  await routeFixture(page, "admin", {});
  const endpoint = "/api/admin/author-applications";
  const requests: string[] = [];
  await page.route((url) => url.pathname === endpoint, async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const url = new URL(route.request().url());
    requests.push(url.searchParams.toString());
    const current = url.searchParams.get("page") === "2" ? 2 : 1;
    return route.fulfill({ headers, json: {
      success: true,
      data: [{ _id: 'b'.repeat(24), status: "pending", user: { name: current === 1 ? "First applicant" : "Second applicant", email: "applicant@example.invalid" } }],
      pagination: { page: current, pages: 2, total: 26, limit: 25 },
    } });
  });
  await page.goto("/admin/author-applications");
  await expect(page.getByText("First applicant")).toBeVisible();
  await expect(page.getByText("applicant@example.invalid")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Second applicant")).toBeVisible();
  await page.getByRole("textbox", { name: "Search applications" }).pressSequentially("fixture", { delay: 15 });
  await expect.poll(() => requests.filter((query) => new URLSearchParams(query).has("search"))).toEqual([
    expect.stringMatching(/page=1.*search=fixture/),
  ]);
});

test("a new book author can be selected while the invitation is queued", async ({ page }) => {
  await routeFixture(page, "admin", {});
  const id = "b".repeat(24);
  const author = { _id: id, name: "Queued Author", email: "queued@example.invalid", role: "author", isActive: true };
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
  let createCount = 0;
  let reads = 0;
  await page.route((url) => url.pathname === "/api/admin/users" || url.pathname === `/api/admin/users/${id}`, async (route) => {
    const method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    if (method === "POST") {
      createCount++;
      return route.fulfill({ status: 201, headers, json: { success: true, data: { ...author, invited: true, emailSent: false, emailDeliveryStatus: "queued" } } });
    }
    if (path.endsWith(id)) {
      reads++;
      return route.fulfill({ headers, json: { success: true, data: { ...author, invited: true, emailSent: true, emailDeliveryStatus: "delivered" } } });
    }
    return route.fulfill({ headers, json: { success: true, data: [] } });
  });
  await page.goto("/admin/books/new");
  await page.getByRole("button", { name: "+ New Author", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.locator("#quickAuthorName").fill(author.name);
  await form.locator("#quickAuthorEmail").fill(author.email);
  await form.getByRole("button", { name: "Create Author" }).click();
  await expect(page.getByText("Invitation queued", { exact: true })).toBeVisible();
  await expect(page.getByText("Queued Author", { exact: true }).first()).toBeVisible();
  expect(createCount).toBe(1);
  expect(reads).toBe(0);
  await page.getByRole("button", { name: "Refresh invitation status" }).click();
  await expect(page.getByText("Invitation delivered", { exact: true })).toBeVisible();
  expect(reads).toBe(1);
});

test("mocked author sees only the configured publishing terms when acceptance is required", async ({ page }) => {
  await routeFixture(page, "author", {
    "/api/publishing-terms": config,
    "/api/authors/me/publishing-terms": { ...config, accepted: false, requiresAcceptance: true },
    "/api/content": { termsSectionsJson: '[{"title":"Publishing agreement","content":"Configured fixture terms."}]' },
  });
  await page.goto("/author/manuscripts/new");
  const consent = page.getByRole("checkbox", { name: "I accept the current publishing terms" });
  await expect(page.getByText("Configured fixture terms.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit Manuscript", exact: true })).toBeDisabled();
  await consent.check();
  await expect(consent).toBeChecked();
});

test("mocked disabled enforcement never forces acceptance", async ({ page }) => {
  const disabled = { currentVersion: null, effectiveAt: null, enforcementEnabled: false };
  await routeFixture(page, "author", {
    "/api/authors/me/publishing-terms": { ...disabled, accepted: false, requiresAcceptance: false },
  });
  await page.goto("/author/manuscripts/new");
  await expect(page.getByRole("button", { name: "Submit Manuscript", exact: true })).toBeEnabled();
  await expect(page.getByRole("checkbox", { name: "I accept the current publishing terms" })).toHaveCount(0);
});

test("author royalty screens use only publisher statements across pages", async ({ page }) => {
  const author = { _id: "a".repeat(24) };
  const statement = (id: string, createdAt: string, status: string, totalUnits: number, totalRoyalty: number) => ({
    _id: id, author, createdAt, status, totalUnits, totalRoyalty, currency: "INR",
    items: [{ book: "fixture-book", bookTitle: "Fixture book", unitsSold: totalUnits, royaltyPerBook: totalRoyalty / totalUnits, totalRoyalty }],
  });
  const entries = [
    statement("november", "2026-11-30T23:59:59Z", "RECORDED", 10, 20_000),
    statement("voided", "2026-11-30T01:00:00Z", "VOID", 100, 100_000),
    statement("december", "2026-12-01T00:00:00Z", "RECORDED", 3, 84),
  ];
  await routeFixture(page, "author", { "/api/authors/me/books": [] });
  const automaticRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/api\/(?:admin\/manual-royalties|authors\/me\/(?:dashboard|analytics|royalties|royalty-settlements|books\/performance))$/.test(path)) automaticRequests.push(path);
  });
  await page.route("**/api/authors/me/manual-royalties?**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization", "access-control-allow-methods": "GET, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const params = new URL(route.request().url()).searchParams;
    expect(params.has("authorId")).toBe(false);
    const first = params.get("page") === "1";
    return route.fulfill({ headers, json: { success: true, data: first ? entries.slice(0, 2) : entries.slice(2), pagination: { pages: 2, total: 3 } } });
  });

  const royaltyTotal = page.getByText("Recorded royalties", { exact: true }).locator("..").locator("dd");
  const copies = page.getByText("Copies recorded", { exact: true }).locator("..").locator("dd");
  await page.goto("/author");
  await expect(royaltyTotal).toHaveText("₹20,084.00");
  await expect(copies).toHaveText("13");
  await page.goto("/author/analytics");
  await page.getByLabel("Start date (UTC)").fill("2026-11-30");
  await page.getByLabel("End date (UTC)").fill("2026-11-30");
  await page.getByRole("button", { name: "Apply dates" }).click();
  await expect(royaltyTotal).toHaveText("₹20,000.00");
  await expect(copies).toHaveText("10");
  await expect(page.getByRole("row").filter({ hasText: "Fixture book" })).toContainText("₹20,000.00");
  await page.goto("/author/royalties");
  await expect(royaltyTotal).toHaveText("₹20,084.00");
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(page.getByText("Voided", { exact: true })).toBeVisible();
  expect(automaticRequests).toEqual([]);
});

test('opening sales and settlement history keeps the publisher totals separate', async ({ page }) => {
  await routeFixture(page, 'author', {
    '/api/authors/me/manual-royalties': [],
    '/api/authors/me/royalties': { accruedKnown: 25, currency: 'INR', history: [] },
    '/api/authors/me/royalty-settlements': [{ _id: 'closed-fixture', settlementNumber: 'Settlement fixture', status: 'PAID', totalRoyalty: 99 }],
    '/api/authors/me/dashboard': { royalties: { paidLifetime: 99, settledPendingPayment: 0, eligibleUnsettled: 25, currency: 'INR' } },
  });
  await page.goto('/author/royalties');
  const total = page.getByText('Recorded royalties', { exact: true }).locator('..').locator('dd');
  await expect(total).toHaveText('₹0.00');
  await page.getByRole('button', { name: 'View sales and settlement history' }).click();
  await expect(page.getByText('Lifetime sales royalties')).toContainText('₹25.00');
  await page.getByRole('button', { name: 'Settlements', exact: true }).click();
  await expect(page.getByText('Settlement fixture')).toBeVisible();
  await expect(page.getByText('Paid to date').locator('..')).toContainText('₹99.00');
  await expect(total).toHaveText('₹0.00');
});

test('Author Studio opens the owner-scoped book instead of a public ID redirect', async ({ page }) => {
  const id = 'b'.repeat(24);
  await routeFixture(page, 'author', {
    '/api/authors/me/books': [{ _id: id, title: 'A private draft', status: 'draft', language: 'Telugu' }],
    [`/api/authors/me/books/${id}`]: { _id: id, title: 'A private draft', status: 'draft', language: 'Telugu' },
  });
  await page.goto('/author/books');
  await page.getByRole('link', { name: 'A private draft' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/author/books/${id}$`));
  await expect(page.getByRole('heading', { name: 'A private draft' })).toBeVisible();
  await expect(page.getByText('Telugu')).toBeVisible();
});

test("contact navigation waits for a click and the contact API waits for submission", async ({ page }) => {
  let contactRequests = 0;
  let routeRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/contact") routeRequests++;
  });
  await page.route("**/api/contact", (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    expect(route.request().method()).toBe("POST");
    contactRequests++;
    return route.fulfill({ headers, json: { success: true } });
  });
  await page.goto("/faq");
  const contact = page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("link", { name: "Contact", exact: true });
  await contact.hover();
  await page.getByRole("link", { name: "Contact Support", exact: true }).hover();
  await page.waitForLoadState("networkidle");
  expect(routeRequests).toBe(0);
  expect(contactRequests).toBe(0);
  await contact.click();
  await expect(page).toHaveURL(/\/contact$/);
  await page.getByLabel("Full Name").fill("Fixture reader");
  await page.getByLabel("Email Address").fill("fixture@example.invalid");
  await page.getByLabel("Inquiry Category").click();
  await page.getByRole("option", { name: "General Inquiry" }).click();
  await page.getByLabel("Your Message").fill("Local browser fixture for the contact form.");
  expect(contactRequests).toBe(0);
  await page.getByRole("button", { name: "Send Message" }).click();
  await expect.poll(() => contactRequests).toBe(1);
  await expect(page.getByText("Thank you for reaching out to Harglim Publishers.", { exact: false })).toBeVisible();
});

test("admin Spotlight loads its own API once after navigation", async ({ page }) => {
  await routeFixture(page, "admin", {
    "/api/admin/dashboard": { recentOrders: [], recentAuthorApplications: [], operationalCounts: {} },
    "/api/admin/spotlights": [],
  });
  const reads: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET" && path.startsWith("/api/")) reads.push(path);
  });
  await page.goto("/admin");
  const link = page.getByRole("navigation", { name: "Admin navigation" }).getByRole("link", { name: "Author Spotlight", exact: true });
  await link.hover();
  await page.waitForLoadState("networkidle");
  expect(reads).toEqual(["/api/users/me/context", "/api/admin/dashboard"]);
  const spotlight = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/admin/spotlights" && response.request().method() === "GET");
  await link.click();
  expect((await spotlight).ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Author Spotlight", exact: true })).toBeVisible();
  expect(reads).toEqual(["/api/users/me/context", "/api/admin/dashboard", "/api/admin/spotlights"]);
});

test("session verification reuses the retried context after refreshing an expired token", async ({ page }) => {
  const user = { _id: "a".repeat(24), role: "admin", name: "Audit admin", email: "audit@example.invalid", isActive: true };
  const contextTokens: (string | undefined)[] = [];
  let refreshes = 0;
  await page.addInitScript((value) => localStorage.setItem("auth-storage", JSON.stringify({ version: 0, state: {
    user: value, token: "expired-access", refreshToken: "fixture-refresh", isAuthenticated: true,
  } })), user);
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/api/auth/refresh" && request.method() === "POST") {
      refreshes++;
      return route.fulfill({ headers, json: { success: true, data: { token: "valid-access", refreshToken: "new-fixture-refresh" } } });
    }
    if (request.method() !== "GET") return route.abort();
    if (path === "/api/users/me/context") {
      const token = request.headers().authorization;
      contextTokens.push(token);
      if (token !== "Bearer valid-access") return route.fulfill({ status: 401, headers, json: { success: false } });
      return route.fulfill({ headers, json: { success: true, data: { user, capabilities: { canAdminister: true, canPublish: false, canAccessAuthorDashboard: false } } } });
    }
    return route.fulfill({ headers, json: { success: true, data: [] } });
  });
  await page.goto("/admin/spotlights");
  await expect(page.getByRole("heading", { name: "Author Spotlight", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(refreshes).toBe(1);
  expect(contextTokens).toEqual(["Bearer expired-access", "Bearer valid-access"]);
});
test("mocked admin monitoring shows metrics and readiness and refreshes on demand", async ({ page }) => {
  await routeFixture(page, "admin", {
    "/api/admin/operations/runtime-metrics": {
      uptimeSeconds: 320, requests: { total: 37, inFlight: 1, statusClasses: { "2xx": 37 }, sampleSize: 37,
        durationMs: { average: 9, p50: 8, p95: 13, p99: 20 } },
      memoryBytes: { rss: 3670016 },
    },
    "/health/ready": { status: "READY" },
  });
  await page.goto("/admin/system");
  await expect(page.getByRole("heading", { name: "System monitoring" })).toBeVisible();
  await expect(page.getByText("Backend is ready")).toBeVisible();
  await expect(page.getByText("20.0 ms")).toBeVisible();
  await expect(page.getByText("3.5 MiB")).toBeVisible();
  await expect(page.getByText("HTTP 2xx")).toBeVisible();
  await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
  const refresh = page.waitForRequest("**/api/admin/operations/runtime-metrics");
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await refresh;
});

for (const [verb, status] of [['Approve', 'PAYMENT_VERIFIED'], ['Reject', 'PAYMENT_REJECTED']] as const) {
  test(`admin can ${verb.toLowerCase()} a pending payment only once`, async ({ page }) => {
    await routeFixture(page, 'admin', {});
    const id = 'b'.repeat(24);
    let saved = 'VERIFICATION_PENDING';
    let writes = 0;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type' };
    await page.route('**/api/admin/operations/payments?**', (route) => route.fulfill({ headers, json: { success: true, data: saved === 'VERIFICATION_PENDING'
      ? [{ _id: id, status: saved, amount: 475, currency: 'INR', order: { orderNumber: 'FIXTURE-ORDER' } }] : [] } }));
    await page.route(`**/api/admin/operations/payments/${id}/${verb.toLowerCase()}`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
      expect(route.request().method()).toBe('POST');
      writes++;
      await new Promise((done) => setTimeout(done, 250));
      saved = status;
      return route.fulfill({ headers, json: { success: true, data: { _id: id, status } } });
    });
    await page.goto('/admin/payments');
    await page.getByRole('button', { name: verb, exact: true }).dblclick();
    await expect(page.getByText('FIXTURE-ORDER')).toHaveCount(0);
    expect(writes).toBe(1);
    expect(saved).toBe(status);
  });
}

test("royalty author lookup pages beyond the first 100 and preserves email search characters", async ({ page }) => {
  await routeFixture(page, "admin", {});
  const email = "a.writer+publisher@example.invalid";
  await page.route("**/api/admin/users?**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization",
      "access-control-allow-methods": "GET, OPTIONS",
    };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const params = new URL(route.request().url()).searchParams;
    const pageNumber = Number(params.get("page"));
    const search = params.get("search");
    expect(params.get("role")).toBe("author");
    expect(params.get("limit")).toBe("25");
    const matches = search === null || search === email;
    return route.fulfill({ headers, json: {
      success: true,
      data: matches ? [{ _id: "b".repeat(24), name: search || pageNumber === 5 ? "Author after 100" : `Author page ${pageNumber}`, email }] : [],
      pagination: { page: pageNumber, limit: 25, pages: search ? (matches ? 1 : 0) : 5, total: search ? (matches ? 1 : 0) : 101 },
    } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/royalties");
  const pages = page.getByRole("navigation", { name: "Author search pages" });
  for (let index = 1; index < 5; index++) {
    await expect(pages).toContainText(`Page ${index} of 5`);
    await pages.getByRole("button", { name: "Next" }).click();
  }
  await expect(pages).toContainText("Page 5 of 5");
  await page.getByRole("textbox", { name: "Search authors" }).fill(email);
  await expect(pages).toHaveCount(0);
  await expect(page.getByText("Searching authors…")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Statement author" }).click();
  await expect(page.getByRole("option", { name: `Author after 100 · ${email}` })).toBeVisible();
});

test("home links published categories to the existing catalog on mobile", async ({ page }) => {
  await routeFixture(page, "author", {
    "/api/categories": [
      { _id: "active", name: "Local histories", slug: "local-histories", active: true },
      { _id: "inactive", name: "Hidden category", slug: "hidden", active: false },
    ],
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const categories = page.getByRole("region", { name: "Browse by category" });
  await expect(categories.getByRole("link", { name: "Local histories" })).toHaveAttribute("href", "/books?category=local-histories");
  await expect(categories.getByText("Hidden category")).toHaveCount(0);
});

test("mocked shipment tracking offers only the available provider", async ({ page }) => {
  const manual = { provider: "manual", label: "Manual courier", available: true, mode: "MANUAL",
    status: "CONFIGURED", supportsAutomaticBooking: false, supportsManualTracking: true };
  await routeFixture(page, "admin", {
    "/api/admin/shipments": { shipments: [{ _id: "bbbbbbbbbbbbbbbbbbbbbbbb", shipmentNumber: "SHP-FIXTURE", status: "CREATED" }] },
    "/api/admin/shipments/couriers": { providers: [manual, { ...manual, provider: "other", label: "Other carrier", available: false }] },
  });
  await page.goto("/admin/shipments");
  await page.getByRole("button", { name: "Assign Courier" }).click();
  const provider = page.getByLabel("Courier provider");
  await expect(provider.locator("option")).toHaveCount(2);
  await provider.selectOption("manual");
  await expect(page.getByRole("textbox", { name: "Courier service" })).toBeEditable();
});
