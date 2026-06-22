import type { GeneratedScenario } from "@/lib/types/automation";

type ScenarioPlannerInput = {
  targetUrl: string;
  pageTitle: string;
  visitedPages: string[];
  ctaCandidates: string[];
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function buildScenarioPlan(
  input: ScenarioPlannerInput
): GeneratedScenario[] {
  const scenarios: GeneratedScenario[] = [];

  scenarios.push({
    id: "homepage-loads",
    name: "Homepage loads successfully",
    description: "Verify the target page opens and the title is correct.",
    steps: [
      `Navigate to ${input.targetUrl}`,
      "Wait for the page to finish initial rendering"
    ],
    expectedAssertions: [
      `Page URL should include ${input.targetUrl}`,
      input.pageTitle
        ? `Page title should include ${input.pageTitle}`
        : "Page title should not be empty"
    ]
  });

  if (input.ctaCandidates.length > 0) {
    const primaryCta = input.ctaCandidates[0];

    scenarios.push({
      id: `cta-visible-${slugify(primaryCta)}`,
      name: `Primary CTA is visible: ${primaryCta}`,
      description: "Verify the main CTA discovered during scan is visible.",
      steps: [
        `Navigate to ${input.targetUrl}`,
        `Locate CTA text "${primaryCta}"`
      ],
      expectedAssertions: [
        `CTA "${primaryCta}" should be visible`
      ]
    });
  }

  if (input.visitedPages.length > 0) {
    scenarios.push({
      id: "visited-pages-recorded",
      name: "Visited pages list is not empty",
      description: "Verify the scan discovered at least one reachable page.",
      steps: [
        `Use scan results for ${input.targetUrl}`
      ],
      expectedAssertions: [
        "Visited pages list should contain at least one URL"
      ]
    });
  }

  return scenarios;
}