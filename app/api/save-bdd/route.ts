import { NextResponse } from "next/server";
import { z } from "zod";

import { saveBddFeatureToDisk } from "@/lib/storage/save-bdd-feature";
import type { SaveBddResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

const requestSchema = z.object({
  fileName: z.string().min(1, "File name is required."),
  featureText: z.string().min(1, "Feature text is required.")
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validationResult = requestSchema.safeParse(body);

    if (!validationResult.success) {
      const response: SaveBddResponse = {
        ok: false,
        saved: false,
        fileName: "",
        filePath: "",
        message: "Validation failed for save-bdd request.",
        errors: validationResult.error.issues.map((issue) => issue.message)
      };

      return NextResponse.json(response, { status: 400 });
    }

    const result = await saveBddFeatureToDisk(validationResult.data);

    return NextResponse.json(result, {
      status: result.ok ? 200 : 500
    });
  } catch (error) {
    const response: SaveBddResponse = {
      ok: false,
      saved: false,
      fileName: "",
      filePath: "",
      message: "Unable to save BDD feature file.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}