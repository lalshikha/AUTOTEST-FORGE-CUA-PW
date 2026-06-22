import { NextResponse } from "next/server";
import { z } from "zod";

import { buildScenarioPlan } from "@/lib/generator/scenario-planner";
import { generatePlaywrightSpec } from "@/lib/generator/playwright-spec-writer";
import type { GenerateResponse } from "@/lib/types/automation";

const generateRequestSchema = z.object({
  targetUrl: z.string().url(),
  pageTitle: z.string().optional().default(""),
  visitedPages: z.array(z.string()).optional().default([]),
  ctaCandidates: z.array(z.string()).optional().default([])
});

function createSpecFileName(targetUrl: string) {
  const host = new URL(targetUrl).hostname.replace(/[^a-z0-9]+/gi, "-");
  return `${host}-generated.spec.ts`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validationResult = generateRequestSchema.safeParse(body);

    if (!validationResult.success) {
      const response: GenerateResponse = {
        ok: false,
        fileName: "",
        targetUrl: "",
        scenarioCount: 0,
        scenarios: [],
        specCode: "",
        message: "Validation failed for the generate request.",
        errors: validationResult.error.issues.map((issue) => issue.message)
      };

      return NextResponse.json(response, { status: 400 });
    }

    const { targetUrl, pageTitle, visitedPages, ctaCandidates } =
      validationResult.data;

    const scenarios = buildScenarioPlan({
      targetUrl,
      pageTitle,
      visitedPages,
      ctaCandidates
    });

    const specCode = generatePlaywrightSpec({
      targetUrl,
      pageTitle,
      ctaCandidates,
      scenarios
    });

    const response: GenerateResponse = {
      ok: true,
      fileName: createSpecFileName(targetUrl),
      targetUrl,
      scenarioCount: scenarios.length,
      scenarios,
      specCode,
      message: `Generated ${scenarios.length} Playwright scenarios.`,
      errors: []
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: GenerateResponse = {
      ok: false,
      fileName: "",
      targetUrl: "",
      scenarioCount: 0,
      scenarios: [],
      specCode: "",
      message: "Unable to generate Playwright test code.",
      errors: [
        error instanceof Error ? error.message : "Unknown server error."
      ]
    };

    return NextResponse.json(response, { status: 500 });
  }
}