function toSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function sanitizeStepText(value: string) {
  return value.replace(/"/g, '\\"').trim();
}

export function buildBddFeature(input: {
  targetUrl: string;
  pageTitle: string;
  visitedPages: string[];
  ctaCandidates: string[];
}) {
  const host = new URL(input.targetUrl).hostname.replace(/^www\./, "");
  const featureName = `Validate public pages for ${host}`;
  const fileName = `${toSlug(host)}.feature`;

  const scenarios: string[] = [];

  scenarios.push(`  Scenario: Verify homepage loads successfully
    Given the user opens "${sanitizeStepText(input.targetUrl)}"
    Then the page URL should be "${sanitizeStepText(input.targetUrl)}"`);

  if (input.pageTitle.trim()) {
    scenarios[0] += `
    And the page title should contain "${sanitizeStepText(input.pageTitle)}"`;
  }

  if (input.ctaCandidates.length > 0) {
    const primaryCta = input.ctaCandidates[0];

    scenarios.push(`  Scenario: Verify primary CTA is visible
    Given the user opens "${sanitizeStepText(input.targetUrl)}"
    Then the link "${sanitizeStepText(primaryCta)}" should be visible`);
  }

  if (input.visitedPages.length > 0) {
    const firstVisitedPage = input.visitedPages[0];

    scenarios.push(`  Scenario: Verify a discovered page is reachable
    Given the user opens "${sanitizeStepText(firstVisitedPage)}"
    Then the page should load successfully`);
  }

  const featureText = `Feature: ${featureName}
  As a QA user
  I want editable BDD scenarios generated from a scanned website
  So that I can maintain them as regression tests

${scenarios.join("\n\n")}
`;

  return {
    fileName,
    featureName,
    featureText,
    scenarioCount: scenarios.length
  };
}