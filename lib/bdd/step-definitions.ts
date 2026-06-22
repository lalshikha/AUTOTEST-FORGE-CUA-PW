import { expect, type Locator, type Page, type Response } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Given, When, Then } = createBdd();

type NavigationState = {
  lastRequestedUrl?: string;
  lastResponse?: Response | null;
  brokenUrls: string[];
};

const navigationState = new WeakMap<Page, NavigationState>();

function getState(page: Page): NavigationState {
  let state = navigationState.get(page);
  if (!state) {
    state = {
      brokenUrls: [],
    };
    navigationState.set(page, state);
  }
  return state;
}

function recordBrokenUrl(page: Page, entry: string): void {
  const state = getState(page);
  if (!state.brokenUrls.includes(entry)) {
    state.brokenUrls.push(entry);
  }
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripTrailingSlash(value: string): string {
  if (value.length > 1 && value.endsWith("/")) {
    return value.slice(0, -1);
  }
  return value;
}

function normalizeUrlForCompare(value: string): string {
  try {
    const url = new URL(value);
    const pathname = stripTrailingSlash(url.pathname);
    const search = url.search || "";
    const hash = url.hash || "";
    return `${url.origin}${pathname}${search}${hash}`;
  } catch {
    return stripTrailingSlash(value.trim());
  }
}

function extractHref(value: string): string | null {
  const match = value.match(/https?:\/\/\S+$/);
  return match ? match[0] : null;
}

function splitLinkTextAndHref(value: string): { text: string; href: string | null } {
  const normalized = normalizeWhitespace(value);
  const href = extractHref(normalized);

  if (!href) {
    return { text: normalized, href: null };
  }

  const arrowMarker = `-> ${href}`;
  if (normalized.includes(arrowMarker)) {
    return {
      text: normalizeWhitespace(normalized.replace(arrowMarker, "")),
      href,
    };
  }

  const hrefIndex = normalized.lastIndexOf(href);
  return {
    text: normalizeWhitespace(normalized.slice(0, hrefIndex)),
    href,
  };
}

function buildUrlCandidates(rawHref: string): Set<string> {
  const candidates = new Set<string>();
  const cleaned = stripTrailingSlash(rawHref.trim());

  if (cleaned) {
    candidates.add(cleaned);
  }

  try {
    const url = new URL(rawHref);
    const absolute = stripTrailingSlash(url.href);
    const pathname = stripTrailingSlash(url.pathname);
    const pathWithSearch = stripTrailingSlash(`${url.pathname}${url.search}${url.hash}`);

    if (absolute) candidates.add(absolute);
    if (pathname) candidates.add(pathname);
    if (pathWithSearch) candidates.add(pathWithSearch);
  } catch {
    // ignore parse errors
  }

  return candidates;
}

function hrefMatches(actualHref: string | null, expectedCandidates: Set<string>): boolean {
  if (!actualHref) return false;

  const actual = stripTrailingSlash(actualHref.trim());

  if (expectedCandidates.has(actual)) {
    return true;
  }

  for (const candidate of expectedCandidates) {
    if (!candidate) continue;
    if (candidate.startsWith("/") && actual.endsWith(candidate)) {
      return true;
    }
  }

  return false;
}

function buildLooseTextRegex(value: string): RegExp {
  const normalized = normalizeWhitespace(value)
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const words = normalized
    .split(" ")
    .filter(Boolean)
    .slice(0, 10)
    .map((word) => escapeRegex(word));

  if (words.length === 0) {
    return /.^/;
  }

  return new RegExp(words.join(".*"), "i");
}

async function findLinkByHref(page: Page, href: string): Promise<Locator | null> {
  const candidates = buildUrlCandidates(href);
  const links = page.locator("a, [role='link']");
  const count = await links.count();

  for (let index = 0; index < count; index++) {
    const link = links.nth(index);

    const [attributeHref, propertyHref] = await Promise.all([
      link.getAttribute("href").catch(() => null),
      link
        .evaluate((element) => {
          const maybeAnchor = element as HTMLAnchorElement;
          return typeof maybeAnchor.href === "string" ? maybeAnchor.href : null;
        })
        .catch(() => null),
    ]);

    if (hrefMatches(attributeHref, candidates) || hrefMatches(propertyHref, candidates)) {
      return link;
    }
  }

  return null;
}

async function findLinkByText(page: Page, text: string): Promise<Locator> {
  const regex = buildLooseTextRegex(text);

  return page.locator("a, [role='link']").filter({ hasText: regex }).first();
}

async function navigateAndStore(page: Page, url: string): Promise<void> {
  const response = await page.goto(url, { waitUntil: "domcontentloaded" });
  const state = getState(page);
  state.lastRequestedUrl = url;
  state.lastResponse = response;
}

Given("the user opens {string}", async ({ page }, url: string) => {
  await navigateAndStore(page, url);
});

When("the user navigates to {string}", async ({ page }, url: string) => {
  await navigateAndStore(page, url);
});

Then("the page should load successfully", async ({ page }) => {
  const state = getState(page);

  await page.waitForLoadState("domcontentloaded");
  await expect.soft(page.locator("body")).toBeVisible();

  if (state.lastRequestedUrl) {
    await expect
      .soft(
        page,
        `Expected browser URL to match requested URL: ${state.lastRequestedUrl}`
      )
      .toHaveURL(
        new RegExp(`^${escapeRegex(normalizeUrlForCompare(state.lastRequestedUrl))}/?$`, "i")
      );
  }

  if (state.lastResponse) {
    const status = state.lastResponse.status();

    if (status >= 400) {
      recordBrokenUrl(
        page,
        `${state.lastRequestedUrl ?? page.url()} -> HTTP ${status}`
      );
    }

    expect.soft(
      status,
      `Expected a non-error HTTP status for ${state.lastRequestedUrl ?? page.url()}, but got ${status}`
    ).toBeLessThan(400);
  } else {
    const statusText = await page.locator("body").textContent().catch(() => "");
    const has404Text = /\b404\b|this page could not be found/i.test(statusText ?? "");

    if (has404Text) {
      recordBrokenUrl(
        page,
        `${state.lastRequestedUrl ?? page.url()} -> page content looks like 404`
      );
    }

    expect.soft(
      statusText ?? "",
      `No navigation response was captured for ${state.lastRequestedUrl ?? page.url()}`
    ).not.toMatch(/\b404\b|this page could not be found/i);
  }
});

Then("the page title should contain {string}", async ({ page }, titleText: string) => {
  const expectedTitle = normalizeWhitespace(titleText);
  await expect.soft(page).toHaveTitle(new RegExp(escapeRegex(expectedTitle), "i"));
});

Then("the page contains text {string}", async ({ page }, text: string) => {
  await expect.soft(page.locator("body")).toContainText(text, { timeout: 10000 });
});

Then("the page does not contain text {string}", async ({ page }, text: string) => {
  await expect.soft(page.locator("body")).not.toContainText(text, { timeout: 3000 });
});

Then("the link {string} should be visible", async ({ page }, rawLink: string) => {
  const { text, href } = splitLinkTextAndHref(rawLink);

  if (href) {
    const byHref = await findLinkByHref(page, href);
    if (byHref) {
      await expect.soft(byHref).toBeVisible({ timeout: 10000 });
      return;
    }
  }

  if (text) {
    const byText = await findLinkByText(page, text);
    await expect.soft(byText).toBeVisible({ timeout: 10000 });
    return;
  }

  expect.soft(false, `Unable to resolve link from step: ${rawLink}`).toBeTruthy();
});

Then("the button {string} should be visible", async ({ page }, buttonText: string) => {
  const expected = normalizeWhitespace(buttonText);

  const exactButton = page
    .getByRole("button", {
      name: new RegExp(`^${escapeRegex(expected)}$`, "i"),
    })
    .first();

  if ((await exactButton.count()) > 0) {
    await expect.soft(exactButton).toBeVisible();
    return;
  }

  const partialButton = page
    .getByRole("button", {
      name: new RegExp(escapeRegex(expected), "i"),
    })
    .first();

  await expect.soft(partialButton).toBeVisible();
});

Then("the broken URL summary should be printed", async ({ page }) => {
  const state = getState(page);
  const lines =
    state.brokenUrls.length === 0
      ? ["No broken URLs were detected."]
      : state.brokenUrls.map((item, index) => `${index + 1}. ${item}`);

  console.log("\n========== BROKEN URL SUMMARY ==========");
  for (const line of lines) {
    console.log(line);
  }
  console.log("========================================\n");

  expect.soft(
    state.brokenUrls,
    state.brokenUrls.length
      ? `Broken URLs detected:\n${state.brokenUrls.join("\n")}`
      : "No broken URLs were detected."
  ).toHaveLength(0);
});