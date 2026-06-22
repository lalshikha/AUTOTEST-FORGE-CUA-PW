import { NextResponse } from "next/server";

import { listBddFiles } from "@/lib/storage/bdd-file-manager";
import type { BddFileListResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

export async function GET() {
  try {
    const files = await listBddFiles();

    const response: BddFileListResponse = {
      ok: true,
      files,
      message: `Loaded ${files.length} BDD file(s).`,
      errors: []
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: BddFileListResponse = {
      ok: false,
      files: [],
      message: "Unable to list BDD files.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}