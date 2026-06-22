import { NextRequest, NextResponse } from "next/server";

import { scanPublicWebsite } from "@/lib/scan/site-scanner";
import type { ScanRequest, ScanResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<ScanRequest>;

    const scanRequest: ScanRequest = {
      targetUrl: body?.targetUrl?.trim() || "",
      scenarioMode: body?.scenarioMode === "crawl" ? "crawl" : "smoke",
    };

    const result: ScanResponse = await scanPublicWebsite(scanRequest);

    return NextResponse.json(result, {
      status: result.ok ? 200 : 400,
    });
  } catch (error) {
    const response: ScanResponse = {
      ok: false,
      runId: "",
      targetUrl: "",
      inputTargetUrl: "",
      firstNavigationFinalUrl: "",
      scenarioMode: "smoke",
      status: "failed",
      message: "Unable to scan the website.",
      discoveredPages: 0,
      discoveredActions: 0,
      pageTitle: "",
      visitedPages: [],
      ctaCandidates: [],
      pageActionGroups: [],
      errors: [error instanceof Error ? error.message : "Unknown server error."],
    };

    return NextResponse.json(response, { status: 500 });
  }
}