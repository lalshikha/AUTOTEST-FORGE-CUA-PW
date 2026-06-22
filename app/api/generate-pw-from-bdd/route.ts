import { NextResponse } from "next/server";

import { generatePlaywrightFromBdd } from "@/lib/bdd/bddgen-runner";
import type { BddToPwGenerateResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

export async function POST() {
  try {
    const result = await generatePlaywrightFromBdd();

    return NextResponse.json(result, {
      status: result.ok ? 200 : 500
    });
  } catch (error) {
    const response: BddToPwGenerateResponse = {
      ok: false,
      command: "",
      outputDirectory: "",
      generatedFiles: [],
      missingStepSnippets: [],
      stdout: "",
      stderr: "",
      message: "Unable to generate Playwright tests from BDD.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}