import { chromium, type Page } from "playwright";

import type {
  ScanPageActionGroup,
  ScanRequest,
  ScanResponse,
} from "@/lib/types/automation";

const MAX_CRAWL_PAGES = 10;
const NAVIGATION_TIMEOUT_MS = 15000;

const TRACKING_PARAM_PREFIXES = [
  "utm_",
  "gclid",
  "dclid",
  "fbclid",
  "msclkid",
  "ved",
  "ei",
  "oq",
  "sclient",
  "source",
];

type ExtractedAction = {
  kind: "link" | "button";
  href: string;
  text: string;
  visible: boolean;
  disabled: boolean;
  sourcePage: string;
};

function shouldDropQueryParam(paramName: string) {
  const lower = paramName.toLowerCase();
  return TRACKING_PARAM_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(prefix)
  );
}

function normalizeUrl(raw: string, baseUrl?: string) {
  try {
    const url = baseUrl ? new URL(raw, baseUrl) : new URL(raw);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    url.hash = "";
    url.hostname = url.hostname.toLowerCase();

    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    }

    const keptParams = new URLSearchParams();
    for (const [key, value] of url.searchParams.entries()) {
      if (!shouldDropQueryParam(key)) {
        keptParams.append(key, value);
      }
    }

    const sorted = Array.from(keptParams.entries()).sort(([a], [b]) =>
      a.localeCompare(b)
    );

    const finalParams = new URLSearchParams();
    for (const [key, value] of sorted) {
      finalParams.append(key, value);
    }

    url.search = finalParams.toString() ? `?${finalParams.toString()}` : "";

    return url.toString();
  } catch {
    return null;
  }
}

function isGoogleBlockedPage(urlString: string) {
  try {
    const url = new URL(urlString);
    return (
      url.hostname.toLowerCase().includes("google.com") &&
      url.pathname.toLowerCase().startsWith("/sorry/index")
    );
  } catch {
    return false;
  }
}

function isSameHost(candidateUrl: string, startUrl: string) {
  try {
    const candidate = new URL(candidateUrl);
    const start = new URL(startUrl);
    return candidate.hostname.toLowerCase() === start.hostname.toLowerCase();
  } catch {
    return false;
  }
}

function pushUnique(target: string[], seen: Set<string>, value: string | null) {
  if (!value) {
    return;
  }

  if (!seen.has(value)) {
    seen.add(value);
    target.push(value);
  }
}

function cleanLabel(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function toLinkLabel(text: string, href: string) {
  const cleanText = cleanLabel(text);
  return cleanText ? `${cleanText} -> ${href}` : href;
}

function toButtonLabel(text: string) {
  return cleanLabel(text);
}

async function dismissCommonOverlays(page: Page) {
  const candidates = [
    "Accept all",
    "I agree",
    "Accept",
    "Agree",
    "Got it",
    "OK",
    "Continue",
  ];

  for (const label of candidates) {
    const button = page.getByRole("button", { name: label }).first();
    if (await button.isVisible().catch(() => false)) {
      await button.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(500).catch(() => {});
      return;
    }
  }
}

async function extractAllPageActions(page: Page): Promise<ExtractedAction[]> {
  return page
    .locator(
      'a[href], button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]'
    )
    .evaluateAll((elements) => {
      function isVisible(el: Element) {
        const htmlEl = el as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        const rect = htmlEl.getBoundingClientRect();

        return !(
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.opacity === "0" ||
          rect.width === 0 ||
          rect.height === 0 ||
          htmlEl.hasAttribute("hidden") ||
          htmlEl.getAttribute("aria-hidden") === "true"
        );
      }

      function getText(el: Element) {
        if (el instanceof HTMLInputElement) {
          return (
            el.value ||
            el.getAttribute("aria-label") ||
            el.getAttribute("title") ||
            ""
          ).trim();
        }

        const htmlEl = el as HTMLElement;
        return (
          htmlEl.innerText ||
          htmlEl.textContent ||
          htmlEl.getAttribute("aria-label") ||
          htmlEl.getAttribute("title") ||
          ""
        ).trim();
      }

      function isDisabled(el: Element) {
        const htmlEl = el as HTMLElement;

        if (htmlEl.hasAttribute("disabled")) {
          return true;
        }

        if (htmlEl.getAttribute("aria-disabled") === "true") {
          return true;
        }

        return false;
      }

      return elements.map((element) => {
        const href =
          element instanceof HTMLAnchorElement
            ? element.href || element.getAttribute("href") || ""
            : "";

        const kind =
          element instanceof HTMLAnchorElement ? "link" : "button";

        return {
          kind,
          href,
          text: getText(element),
          visible: isVisible(element),
          disabled: isDisabled(element),
          sourcePage: window.location.href,
        };
      });
    });
}

function buildSortedPageActionGroups(
  pageActionMap: Map<string, { links: Set<string>; buttons: Set<string> }>
): ScanPageActionGroup[] {
  return Array.from(pageActionMap.entries())
    .map(([pageUrl, actions]) => ({
      pageUrl,
      links: Array.from(actions.links).sort((a, b) => a.localeCompare(b)),
      buttons: Array.from(actions.buttons).sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.pageUrl.localeCompare(b.pageUrl));
}

export async function scanPublicWebsite(
  request: ScanRequest
): Promise<ScanResponse> {
  const inputTargetUrl = request.targetUrl.trim();
  const scenarioMode = request.scenarioMode;

  if (!inputTargetUrl) {
    return {
      ok: false,
      runId: "",
      targetUrl: request.targetUrl,
      inputTargetUrl: request.targetUrl,
      firstNavigationFinalUrl: "",
      scenarioMode: request.scenarioMode,
      status: "failed",
      message: "Target URL is required.",
      discoveredPages: 0,
      discoveredActions: 0,
      pageTitle: "",
      visitedPages: [],
      ctaCandidates: [],
      pageActionGroups: [],
      errors: ["targetUrl is required."],
    };
  }

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
    });

    const context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
      viewport: { width: 1440, height: 900 },
      locale: "en-US",
    });

    const page = await context.newPage();
    page.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);

    const response = await page.goto(inputTargetUrl, {
      waitUntil: "domcontentloaded",
      timeout: NAVIGATION_TIMEOUT_MS,
    });

    await dismissCommonOverlays(page);
    await page.waitForLoadState("networkidle").catch(() => {});

    const firstNavigationFinalUrl = normalizeUrl(page.url()) || page.url();
    const pageTitle = (await page.title().catch(() => "")) || "";
    const runId = `scan-${Date.now()}`;

    if (isGoogleBlockedPage(firstNavigationFinalUrl)) {
      return {
        ok: false,
        runId,
        targetUrl: inputTargetUrl,
        inputTargetUrl,
        firstNavigationFinalUrl,
        scenarioMode,
        status: "failed",
        message:
          "Scan was blocked by Google unusual-traffic protection. The homepage actions were not available for extraction.",
        discoveredPages: 0,
        discoveredActions: 0,
        pageTitle,
        visitedPages: [],
        ctaCandidates: [],
        pageActionGroups: [],
        errors: [
          "Google returned /sorry/index, so the real homepage was not scanned.",
          `HTTP status: ${response?.status() ?? "unknown"}`,
        ],
      };
    }

    const discoveredUrls: string[] = [];
    const discoveredUrlSet = new Set<string>();
    const actionCandidates: string[] = [];
    const actionSet = new Set<string>();
    const pageActionMap = new Map<string, { links: Set<string>; buttons: Set<string> }>();

    pushUnique(
      discoveredUrls,
      discoveredUrlSet,
      normalizeUrl(inputTargetUrl) || inputTargetUrl
    );
    pushUnique(discoveredUrls, discoveredUrlSet, firstNavigationFinalUrl);

    const crawlQueue: string[] = [firstNavigationFinalUrl];
    const crawledSet = new Set<string>();

    while (crawlQueue.length > 0) {
      const currentUrl = crawlQueue.shift();

      if (!currentUrl || crawledSet.has(currentUrl)) {
        continue;
      }

      crawledSet.add(currentUrl);

      if (crawledSet.size > 1) {
        await page.goto(currentUrl, {
          waitUntil: "domcontentloaded",
          timeout: NAVIGATION_TIMEOUT_MS,
        });
        await dismissCommonOverlays(page);
        await page.waitForLoadState("networkidle").catch(() => {});
      }

      const currentFinalUrl = normalizeUrl(page.url()) || page.url();

      if (isGoogleBlockedPage(currentFinalUrl)) {
        continue;
      }

      pushUnique(discoveredUrls, discoveredUrlSet, currentFinalUrl);

      if (!pageActionMap.has(currentFinalUrl)) {
        pageActionMap.set(currentFinalUrl, {
          links: new Set<string>(),
          buttons: new Set<string>(),
        });
      }

      const actions = await extractAllPageActions(page);

      for (const action of actions) {
        const sourcePage = normalizeUrl(action.sourcePage) || currentFinalUrl;

        if (!pageActionMap.has(sourcePage)) {
          pageActionMap.set(sourcePage, {
            links: new Set<string>(),
            buttons: new Set<string>(),
          });
        }

        const groupedActions = pageActionMap.get(sourcePage)!;

        if (action.kind === "link") {
          const normalizedHref = normalizeUrl(action.href, sourcePage);

          if (!normalizedHref) {
            continue;
          }

          pushUnique(discoveredUrls, discoveredUrlSet, normalizedHref);

          if (action.visible && !action.disabled) {
            const label = toLinkLabel(action.text, normalizedHref);
            pushUnique(actionCandidates, actionSet, label);
            groupedActions.links.add(label);
          }

          if (
            scenarioMode === "crawl" &&
            crawledSet.size + crawlQueue.length < MAX_CRAWL_PAGES &&
            isSameHost(normalizedHref, inputTargetUrl) &&
            !crawledSet.has(normalizedHref) &&
            !crawlQueue.includes(normalizedHref)
          ) {
            crawlQueue.push(normalizedHref);
          }

          continue;
        }

        if (action.visible && !action.disabled) {
          const label = toButtonLabel(action.text);
          if (label) {
            pushUnique(actionCandidates, actionSet, label);
            groupedActions.buttons.add(label);
          }
        }
      }

      if (scenarioMode !== "crawl") {
        break;
      }
    }

    return {
      ok: true,
      runId,
      targetUrl: inputTargetUrl,
      inputTargetUrl,
      firstNavigationFinalUrl,
      scenarioMode,
      status: "completed",
      message:
        scenarioMode === "crawl"
          ? `Scan completed. Discovered ${discoveredUrls.length} unique links and ${actionCandidates.length} visible actions across up to ${Math.min(
              crawledSet.size,
              MAX_CRAWL_PAGES
            )} page(s).`
          : `Scan completed. Discovered ${discoveredUrls.length} unique links and ${actionCandidates.length} visible actions on the loaded page.`,
      discoveredPages: discoveredUrls.length,
      discoveredActions: actionCandidates.length,
      pageTitle,
      visitedPages: discoveredUrls,
      ctaCandidates: actionCandidates,
      pageActionGroups: buildSortedPageActionGroups(pageActionMap),
      errors: [],
    };
  } catch (error) {
    return {
      ok: false,
      runId: "",
      targetUrl: inputTargetUrl,
      inputTargetUrl,
      firstNavigationFinalUrl: "",
      scenarioMode,
      status: "failed",
      message: "Unable to scan the website.",
      discoveredPages: 0,
      discoveredActions: 0,
      pageTitle: "",
      visitedPages: [],
      ctaCandidates: [],
      pageActionGroups: [],
      errors: [error instanceof Error ? error.message : "Unknown scan error."],
    };
  } finally {
    await browser?.close().catch(() => {});
  }
}