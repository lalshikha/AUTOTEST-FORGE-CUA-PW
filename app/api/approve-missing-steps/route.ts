import { NextRequest, NextResponse } from "next/server";

import { appendApprovedStepSnippets } from "@/lib/bdd/step-definitions-manager";
import type { ApproveMissingStepsResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

type RequestBody = {
  snippets?: string[];
};

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RequestBody;
    const snippets = Array.isArray(body?.snippets) ? body.snippets : [];

    if (snippets.length === 0) {
      const response: ApproveMissingStepsResponse = {
        ok: false,
        filePath: "",
        appendedSnippets: [],
        skippedSnippets: [],
        message: "No approved step snippets were provided.",
        errors: ["snippets must be a non-empty array."]
      };

      return NextResponse.json(response, { status: 400 });
    }

    const result = await appendApprovedStepSnippets(snippets);

    return NextResponse.json(result, {
      status: result.ok ? 200 : 500
    });
  } catch (error) {
    const response: ApproveMissingStepsResponse = {
      ok: false,
      filePath: "",
      appendedSnippets: [],
      skippedSnippets: [],
      message: "Unable to approve missing step snippets.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}