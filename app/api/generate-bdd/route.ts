import { NextRequest, NextResponse } from "next/server";

import type {
  BddGenerateResponse,
  ScanPageActionGroup,
} from "@/lib/types/automation";

export const runtime = "nodejs";

type RequestBody = {
  targetUrl?: string;
  pageTitle?: string;
  visitedPages?: string[];
  ctaCandidates?: string[];
  pageActionGroups?: ScanPageActionGroup[];
};

type PageGroup = {
  pageUrl: string;
  links: string[];
  buttons: string[];
};

function normalizeUrl(raw: string, baseUrl?: string) {
  try {
    const url = baseUrl ? new URL(raw.trim(), baseUrl) : new URL(raw.trim());

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    url.hash = "";
    url.hostname = url.hostname.toLowerCase();

    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    }

    return url.toString();
  } catch {
    return null;
  }
}

function dedupe(values: string[]) {
  return Array.from(
    new Set(values.map((value) => value.trim()).filter(Boolean))
  );
}

function toSlug(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "generated-feature"
  );
}

function toWordsFromHost(hostname: string) {
  return hostname
    .replace(/^www\./i, "")
    .split(".")
    .filter(Boolean)
    .join(" ");
}

function toTitleCase(value: string) {
  return value.replace(/\b\w/g, (match) => match.toUpperCase());
}

function escapeForGherkin(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function isHttpUrl(value: string) {
  return /^https?:\/\//i.test(value.trim());
}

function splitActionCandidate(candidate: string) {
  const [textPart, hrefPart] = candidate.split(" -> ");
  return {
    text: (textPart || candidate).trim(),
    href: (hrefPart || "").trim(),
  };
}

function sanitizeLinkCandidate(candidate: string, baseUrl?: string) {
  const { text, href } = splitActionCandidate(candidate);

  if (href) {
    const normalizedHref = normalizeUrl(href, baseUrl) || href;
    return text ? `${text} -> ${normalizedHref}` : normalizedHref;
  }

  if (isHttpUrl(text)) {
    return normalizeUrl(text, baseUrl) || text;
  }

  return text;
}

function sanitizeButtonCandidate(candidate: string) {
  return candidate.trim().replace(/\s+/g, " ");
}

function pickHomepage(targetUrl: string, visitedPages: string[]) {
  const normalizedTarget = normalizeUrl(targetUrl) || targetUrl;
  const normalizedVisited = visitedPages
    .map((value) => normalizeUrl(value))
    .filter((value): value is string => Boolean(value));

  return (
    normalizedVisited.find((value) => value === normalizedTarget) ||
    normalizedVisited[0] ||
    normalizedTarget
  );
}

function buildFallbackPageGroups(
  homepage: string,
  ctaCandidates: string[]
): PageGroup[] {
  const links: string[] = [];
  const buttons: string[] = [];

  for (const candidate of dedupe(ctaCandidates)) {
    const parsed = splitActionCandidate(candidate);

    if (!parsed.text) {
      continue;
    }

    if (parsed.href || isHttpUrl(parsed.text)) {
      links.push(sanitizeLinkCandidate(candidate, homepage));
    } else {
      buttons.push(sanitizeButtonCandidate(candidate));
    }
  }

  return [
    {
      pageUrl: homepage,
      links: dedupe(links),
      buttons: dedupe(buttons),
    },
  ];
}

function normalizePageActionGroups(
  homepage: string,
  rawPageActionGroups: ScanPageActionGroup[] | undefined,
  fallbackCandidates: string[]
): PageGroup[] {
  const sourceGroups =
    rawPageActionGroups && rawPageActionGroups.length > 0
      ? rawPageActionGroups
      : buildFallbackPageGroups(homepage, fallbackCandidates);

  const groupedMap = new Map<string, PageGroup>();

  for (const group of sourceGroups) {
    const pageUrl = normalizeUrl(group.pageUrl) || homepage;
    const links = dedupe(
      (group.links ?? [])
        .map((candidate) => sanitizeLinkCandidate(candidate, pageUrl))
        .filter(Boolean)
    );
    const buttons = dedupe(
      (group.buttons ?? []).map(sanitizeButtonCandidate).filter(Boolean)
    );

    if (!groupedMap.has(pageUrl)) {
      groupedMap.set(pageUrl, {
        pageUrl,
        links: [],
        buttons: [],
      });
    }

    const current = groupedMap.get(pageUrl)!;
    current.links = dedupe([...current.links, ...links]);
    current.buttons = dedupe([...current.buttons, ...buttons]);
  }

  return Array.from(groupedMap.values()).sort((a, b) => {
    if (a.pageUrl === homepage) {
      return -1;
    }
    if (b.pageUrl === homepage) {
      return 1;
    }
    return a.pageUrl.localeCompare(b.pageUrl);
  });
}

function isMainHost(urlString: string, homepage: string) {
  try {
    const url = new URL(urlString);
    const home = new URL(homepage);
    return url.hostname.toLowerCase() === home.hostname.toLowerCase();
  } catch {
    return false;
  }
}

function scenarioNameForPage(pageUrl: string, homepage: string, index: number) {
  if (pageUrl === homepage) {
    return "Verify homepage actions";
  }

  const pathname = new URL(pageUrl).pathname;
  const label = pathname === "/" ? "root page" : pathname.replace(/^\/+/, "");
  return `Verify page ${index + 1} actions for ${label}`;
}

function buildLinkAssertionLine(candidate: string, currentPageUrl: string) {
  const { text, href } = splitActionCandidate(candidate);

  if (href) {
    return `  And the link "${escapeForGherkin(candidate)}" should be visible`;
  }

  if (isHttpUrl(text)) {
    const normalizedOnlyUrl = normalizeUrl(text, currentPageUrl) || text;
    const normalizedCurrentPage = normalizeUrl(currentPageUrl) || currentPageUrl;

    if (normalizedOnlyUrl === normalizedCurrentPage) {
      return "";
    }

    return `  And a link to "${escapeForGherkin(normalizedOnlyUrl)}" should be visible`;
  }

  return `  And the link "${escapeForGherkin(text)}" should be visible`;
}

function buildDetailedScenarioForPage(
  page: PageGroup,
  homepage: string,
  index: number,
  featurePageTitle: string
) {
  const lines: string[] = [
    `Scenario: ${scenarioNameForPage(page.pageUrl, homepage, index)}`,
    `  Given the user opens "${escapeForGherkin(page.pageUrl)}"`,
    `  Then the page should load successfully`,
  ];

  if (page.pageUrl === homepage) {
    if (featurePageTitle.trim()) {
      lines.push(
        `  And the page title should contain "${escapeForGherkin(
          featurePageTitle.trim()
        )}"`
      );
    } else {
      lines.push(`  And the page title should not be empty`);
    }
  }

  for (const link of page.links) {
    const line = buildLinkAssertionLine(link, page.pageUrl);
    if (line) {
      lines.push(line);
    }
  }

  for (const button of page.buttons) {
    lines.push(`  And the button "${escapeForGherkin(button)}" should be visible`);
  }

  return lines.join("\n");
}

function buildLoadOnlyScenario(
  name: string,
  pageUrls: string[],
  includeTitleCheck = false,
  featurePageTitle = ""
) {
  const lines: string[] = [`Scenario: ${name}`];

  pageUrls.forEach((pageUrl, index) => {
    if (index === 0) {
      lines.push(`  Given the user opens "${escapeForGherkin(pageUrl)}"`);
      lines.push(`  Then the page should load successfully`);
    } else {
      lines.push(`  When the user navigates to "${escapeForGherkin(pageUrl)}"`);
      lines.push(`  Then the page should load successfully`);
    }

    if (includeTitleCheck && index === 0) {
      if (featurePageTitle.trim()) {
        lines.push(
          `  And the page title should contain "${escapeForGherkin(
            featurePageTitle.trim()
          )}"`
        );
      } else {
        lines.push(`  And the page title should not be empty`);
      }
    }
  });

  return lines.join("\n");
}

function buildFeatureText(input: {
  targetUrl: string;
  pageTitle: string;
  visitedPages: string[];
  ctaCandidates: string[];
  pageActionGroups?: ScanPageActionGroup[];
}) {
  const homepage = pickHomepage(input.targetUrl, input.visitedPages);
  const hostname = new URL(homepage).hostname.replace(/^www\./i, "");
  const featureLabel = `Validate public pages for ${hostname}`;

  const pageGroups = normalizePageActionGroups(
    homepage,
    input.pageActionGroups,
    input.ctaCandidates
  );

  const discoveredVisitedPages = dedupe(
    input.visitedPages
      .map((value) => normalizeUrl(value))
      .filter((value): value is string => Boolean(value))
  );

  const allKnownMap = new Map<string, PageGroup>();

  for (const group of pageGroups) {
    allKnownMap.set(group.pageUrl, group);
  }

  for (const pageUrl of discoveredVisitedPages) {
    if (!allKnownMap.has(pageUrl)) {
      allKnownMap.set(pageUrl, {
        pageUrl,
        links: [],
        buttons: [],
      });
    }
  }

  const allPages = Array.from(allKnownMap.values()).sort((a, b) => {
    if (a.pageUrl === homepage) {
      return -1;
    }
    if (b.pageUrl === homepage) {
      return 1;
    }
    return a.pageUrl.localeCompare(b.pageUrl);
  });

  const detailedPages = allPages.filter(
    (page) => page.links.length > 0 || page.buttons.length > 0
  );

  const loadOnlyPages = allPages.filter(
    (page) => page.links.length === 0 && page.buttons.length === 0
  );

  const internalLoadOnlyPages = loadOnlyPages
    .filter((page) => isMainHost(page.pageUrl, homepage))
    .map((page) => page.pageUrl);

  const scenarios: string[] = [];

  detailedPages.forEach((page, index) => {
    scenarios.push(
      buildDetailedScenarioForPage(page, homepage, index, input.pageTitle)
    );
  });

  if (internalLoadOnlyPages.length > 0) {
    scenarios.push(
      buildLoadOnlyScenario(
        "Verify auxiliary internal pages load successfully",
        internalLoadOnlyPages
      )
    );
  }

  const featureText = [
    `Feature: ${featureLabel}`,
    `  As a QA user`,
    `  I want editable BDD scenarios generated from a scanned website`,
    `  So that I can maintain them as regression tests`,
    ``,
    scenarios.join("\n\n"),
    ``,
  ].join("\n");

  return {
    featureLabel,
    featureText,
    scenarioCount: scenarios.length,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RequestBody;

    const rawTargetUrl = body?.targetUrl?.trim() || "";
    const targetUrl = normalizeUrl(rawTargetUrl);

    if (!rawTargetUrl || !targetUrl) {
      const response: BddGenerateResponse = {
        ok: false,
        fileName: "",
        featureName: "",
        targetUrl: rawTargetUrl,
        featureText: "",
        scenarioCount: 0,
        message: "A valid targetUrl is required to generate BDD.",
        errors: ["targetUrl must be a valid http or https URL."],
      };

      return NextResponse.json(response, { status: 400 });
    }

    const visitedPages = dedupe(
      (body?.visitedPages ?? [])
        .map((value) => normalizeUrl(value))
        .filter((value): value is string => Boolean(value))
    );

    const safeVisitedPages = visitedPages.length > 0 ? visitedPages : [targetUrl];
    const pageTitle = (body?.pageTitle ?? "").trim();
    const ctaCandidates = dedupe(body?.ctaCandidates ?? []);
    const pageActionGroups = body?.pageActionGroups ?? [];

    const { featureText, scenarioCount } = buildFeatureText({
      targetUrl,
      pageTitle,
      visitedPages: safeVisitedPages,
      ctaCandidates,
      pageActionGroups,
    });

    const hostname = new URL(targetUrl).hostname.replace(/^www\./i, "");
    const fileName = `${toSlug(hostname)}.feature`;
    const featureName = toTitleCase(toWordsFromHost(hostname));

    const response: BddGenerateResponse = {
      ok: true,
      fileName,
      featureName,
      targetUrl,
      featureText,
      scenarioCount,
      message: `BDD feature file generated successfully with ${scenarioCount} optimized scenario(s).`,
      errors: [],
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: BddGenerateResponse = {
      ok: false,
      fileName: "",
      featureName: "",
      targetUrl: "",
      featureText: "",
      scenarioCount: 0,
      message: "Unable to generate BDD feature file.",
      errors: [error instanceof Error ? error.message : "Unknown server error."],
    };

    return NextResponse.json(response, { status: 500 });
  }
}