import { chromium } from "@playwright/test";

import type { ScenarioMode } from "@/lib/types/automation";
import {
  extractDomSummary,
  type DomSummary
} from "@/lib/scanner/dom-extractor";

export type PublicSiteScanInput = {
  runId: string;
  targetUrl: string;
  scenarioMode: ScenarioMode;
};

export type PublicSiteScanResult = {
  runId: string;
  initialUrl: string;
  finalUrl: string;
  discoveredPages: number;
  discoveredActions: number;
  visitedPages: string[];
  pageTitle: string;
  ctaCandidates: string[];
  errors: string[];
};

export async function scanPublicSite(
  input: PublicSiteScanInput
): Promise<PublicSiteScanResult> {
  const browser = await chromium.launch({
    headless: true
  });

  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 }
  });

  const page = await context.newPage();

  const queue = [input.targetUrl];
  const visited = new Set<string>();
  const discoveredInternalPages = new Set<string>();
  const visitedPages: string[] = [];
  const errors: string[] = [];
  const ctaCandidateSet = new Set<string>();

  let pageTitle = "";
  let finalUrl = input.targetUrl;

  const maxPages = input.scenarioMode === "smoke" ? 3 : 8;

  try {
    while (queue.length > 0 && visited.size < maxPages) {
      const currentUrl = queue.shift();

      if (!currentUrl || visited.has(currentUrl)) {
        continue;
      }

      try {
        await page.goto(currentUrl, {
          waitUntil: "domcontentloaded",
          timeout: 30000
        });

        const summary: DomSummary = await extractDomSummary(page, input.targetUrl);

        visited.add(summary.finalUrl);
        visitedPages.push(summary.finalUrl);

        if (!pageTitle) {
          pageTitle = summary.pageTitle;
        }

        finalUrl = summary.finalUrl;

        for (const cta of summary.ctaCandidates) {
          ctaCandidateSet.add(cta);
        }

        for (const link of summary.links) {
          if (!link.sameOrigin) {
            continue;
          }

          discoveredInternalPages.add(link.href);

          const alreadyQueued = queue.includes(link.href);
          const alreadyVisited = visited.has(link.href);

          if (!alreadyQueued && !alreadyVisited && queue.length < maxPages * 5) {
            queue.push(link.href);
          }
        }
      } catch (error) {
        visited.add(currentUrl);
        errors.push(
          `Failed to scan ${currentUrl}: ${
            error instanceof Error ? error.message : "Unknown page error"
          }`
        );
      }
    }

    let discoveredActions = 0;

    for (const scannedUrl of visitedPages) {
      try {
        await page.goto(scannedUrl, {
          waitUntil: "domcontentloaded",
          timeout: 30000
        });

        const summary = await extractDomSummary(page, input.targetUrl);

        discoveredActions +=
          summary.buttons.length +
          summary.forms.length +
          summary.ctaCandidates.length;

        for (const cta of summary.ctaCandidates) {
          ctaCandidateSet.add(cta);
        }
      } catch (error) {
        errors.push(
          `Failed to summarize ${scannedUrl}: ${
            error instanceof Error ? error.message : "Unknown summary error"
          }`
        );
      }
    }

    return {
      runId: input.runId,
      initialUrl: input.targetUrl,
      finalUrl,
      discoveredPages: discoveredInternalPages.size || visitedPages.length,
      discoveredActions,
      visitedPages,
      pageTitle: pageTitle || "Untitled page",
      ctaCandidates: Array.from(ctaCandidateSet),
      errors
    };
  } finally {
    await page.close();
    await context.close();
    await browser.close();
  }
}