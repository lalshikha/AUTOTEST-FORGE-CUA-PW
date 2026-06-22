import type { GeneratedScenario } from "@/lib/types/automation";

type SpecWriterInput = {
  targetUrl: string;
  pageTitle: string;
  ctaCandidates: string[];
  scenarios: GeneratedScenario[];
};

function escapeForSingleQuote(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function escapeForRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTitleAssertion(pageTitle: string) {
  if (!pageTitle.trim()) {
    return "await expect(page).not.toHaveTitle('');";
  }

  return `await expect(page).toHaveTitle(/${escapeForRegex(pageTitle)}/i);`;
}

function buildUrlAssertion(targetUrl: string) {
  const safeUrl = escapeForSingleQuote(targetUrl);
  return `await expect(page).toHaveURL('${safeUrl}');`;
}

function buildCtaAssertion(ctaCandidates: string[]) {
  if (ctaCandidates.length === 0) {
    return `await expect(page.locator("body")).toBeVisible();`;
  }

  const primaryCta = escapeForRegex(ctaCandidates[0]);

  return [
    `const primaryCta = page.getByRole('link', { name: /${primaryCta}/i }).first();`,
    `await expect(primaryCta).toBeVisible();`
  ].join("\n    ");
}

export function generatePlaywrightSpec(input: SpecWriterInput) {
  const safeUrl = escapeForSingleQuote(input.targetUrl);
  const scenarioSummary = input.scenarios
    .map((scenario) => `- ${scenario.name}: ${scenario.description}`)
    .join("\n");

  return `import { test, expect } from '@playwright/test';

test.describe('Generated scan-based tests', () => {
  test('homepage loads successfully', async ({ page }) => {
    await page.goto('${safeUrl}');
    ${buildUrlAssertion(input.targetUrl)}
    ${buildTitleAssertion(input.pageTitle)}
  });

  test('primary CTA is visible', async ({ page }) => {
    await page.goto('${safeUrl}');
    ${buildCtaAssertion(input.ctaCandidates)}
  });
});

/*
Scenario plan used for generation:
${scenarioSummary || "- No scenarios were generated"}
*/
`;
}