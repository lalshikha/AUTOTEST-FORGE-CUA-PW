import { NextRequest, NextResponse } from "next/server";

import { normalizeVisitedPages } from "@/lib/scan/visited-pages";
import type { NormalizeVisitedPagesResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

type RequestBody = {
  visitedPages?: string[];
};

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RequestBody;
    const rawVisitedPages = Array.isArray(body?.visitedPages)
      ? body.visitedPages
      : [];

    const result = normalizeVisitedPages(rawVisitedPages);

    const response: NormalizeVisitedPagesResponse = {
      ok: true,
      originalCount: rawVisitedPages.length,
      normalizedCount: result.visitedPages.length,
      visitedPages: result.visitedPages,
      removedUrls: result.removedUrls,
      message: `Normalized visited pages from ${rawVisitedPages.length} to ${result.visitedPages.length}.`,
      errors: []
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const response: NormalizeVisitedPagesResponse = {
      ok: false,
      originalCount: 0,
      normalizedCount: 0,
      visitedPages: [],
      removedUrls: [],
      message: "Unable to normalize visited pages.",
      errors: [error instanceof Error ? error.message : "Unknown server error."]
    };

    return NextResponse.json(response, { status: 500 });
  }
}