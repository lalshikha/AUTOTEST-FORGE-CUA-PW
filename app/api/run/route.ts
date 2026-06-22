import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { access, rm } from "node:fs/promises";
import path from "node:path";

import { writeReadableHtmlReport } from "@/lib/report/html-report";
import type { RunResponse } from "@/lib/types/automation";

export const runtime = "nodejs";

type RequestBody = {
  fileName?: string;
};

function quoteArg(value: string) {
  if (!value.includes(" ")) {
    return value;
  }

  return `"${value.replace(/"/g, '\\"')}"`;
}

function featureFileToSpecFile(fileName: string) {
  return fileName.replace(/\.feature$/i, ".feature.spec.js");
}

function runCommand(command: string, args: string[]) {
  return new Promise<{
    exitCode: number;
    stdout: string;
    stderr: string;
  }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      shell: true,
      env: {
        ...process.env,
        PLAYWRIGHT_HTML_OPEN: "never",
      },
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);

    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout,
        stderr,
      });
    });
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RequestBody;
    const fileName = body?.fileName?.trim() || "";

    if (!fileName) {
      const response: RunResponse = {
        ok: false,
        fileName: "",
        status: "failed",
        command: "",
        exitCode: 1,
        durationMs: 0,
        stdout: "",
        stderr: "",
        htmlReportPath: "",
        htmlReportUrl: "",
        playwrightHtmlReportPath: "",
        message: "fileName is required.",
        errors: ["fileName is required."],
      };

      return NextResponse.json(response, { status: 400 });
    }

    const generatedSpecFile = path.join(
      process.cwd(),
      ".features-gen",
      featureFileToSpecFile(fileName)
    );

    await access(generatedSpecFile);

    await rm(path.join(process.cwd(), "public", "reports", "latest"), {
      recursive: true,
      force: true,
    });

    const commandArgs = [
      "playwright",
      "test",
      generatedSpecFile,
      "--project=chromium",
      "--reporter=line,html",
    ];

    const command = `npx ${commandArgs.map(quoteArg).join(" ")}`;
    const startTime = Date.now();

    const result = await runCommand("npx", commandArgs);
    const durationMs = Date.now() - startTime;
    const status = result.exitCode === 0 ? "passed" : "failed";

    const playwrightHtmlReportPath = path.join(
      process.cwd(),
      "playwright-report",
      "index.html"
    );

    const readableReport = await writeReadableHtmlReport({
      title: `Automation run report - ${fileName}`,
      fileName,
      status,
      command,
      exitCode: result.exitCode,
      durationMs,
      stdout: result.stdout,
      stderr: result.stderr,
      errors: [],
      playwrightHtmlReportPath,
    });

    const response: RunResponse = {
      ok: true,
      fileName,
      status,
      command,
      exitCode: result.exitCode,
      durationMs,
      stdout: result.stdout,
      stderr: result.stderr,
      htmlReportPath: readableReport.htmlReportPath,
      htmlReportUrl: readableReport.htmlReportUrl,
      playwrightHtmlReportPath,
      message:
        status === "passed"
          ? "Playwright run completed successfully."
          : "Playwright run completed with failures.",
      errors: [],
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown run error.";

    const fallbackReport = await writeReadableHtmlReport({
      title: "Automation run report - failed before execution",
      fileName: "N/A",
      status: "failed",
      command: "",
      exitCode: 1,
      durationMs: 0,
      stdout: "",
      stderr: message,
      errors: [message],
      playwrightHtmlReportPath: "",
    });

    const response: RunResponse = {
      ok: false,
      fileName: "",
      status: "failed",
      command: "",
      exitCode: 1,
      durationMs: 0,
      stdout: "",
      stderr: message,
      htmlReportPath: fallbackReport.htmlReportPath,
      htmlReportUrl: fallbackReport.htmlReportUrl,
      playwrightHtmlReportPath: "",
      message: "Unable to run Playwright tests.",
      errors: [message],
    };

    return NextResponse.json(response, { status: 500 });
  }
}