import { NextResponse } from "next/server";
import { z } from "zod";

import { readBddFile, updateBddFile } from "@/lib/storage/bdd-file-manager";
import type { BddFileContentResponse, SaveBddResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

const updateSchema = z.object({
  fileName: z.string().min(1, "File name is required."),
  featureText: z.string().min(1, "Feature text is required.")
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const fileName = searchParams.get("fileName");

    if (!fileName) {
      const response: BddFileContentResponse = {
        ok: false,
        fileName: "",
        filePath: "",
        featureText: "",
        message: "File name is required.",
        errors: ["Missing fileName query parameter."]
      };

      return NextResponse.json(response, { status: 400 });
    }

    const result = await readBddFile(fileName);

    const response: BddFileContentResponse = {
      ok: true,
      fileName: result.fileName,
      filePath: result.filePath,
      featureText: result.featureText,
      message: "BDD file loaded successfully.",
      errors: []
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: BddFileContentResponse = {
      ok: false,
      fileName: "",
      filePath: "",
      featureText: "",
      message: "Unable to load BDD file.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validationResult = updateSchema.safeParse(body);

    if (!validationResult.success) {
      const response: SaveBddResponse = {
        ok: false,
        saved: false,
        fileName: "",
        filePath: "",
        message: "Validation failed for BDD file update.",
        errors: validationResult.error.issues.map((issue) => issue.message)
      };

      return NextResponse.json(response, { status: 400 });
    }

    const result = await updateBddFile(validationResult.data);

    const response: SaveBddResponse = {
      ok: true,
      saved: true,
      fileName: result.fileName,
      filePath: result.filePath,
      message: "BDD file updated successfully.",
      errors: []
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: SaveBddResponse = {
      ok: false,
      saved: false,
      fileName: "",
      filePath: "",
      message: "Unable to update BDD file.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}