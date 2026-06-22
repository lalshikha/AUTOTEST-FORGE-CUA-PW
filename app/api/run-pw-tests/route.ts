// app/api/run-pw-tests/route.ts
import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";

type RunResponse = {
  ok: boolean;
  fileName: string;
  status: string;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  message: string;
  errors: string[];
  htmlReportUrl?: string;
};

function runCommand(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = {}
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      shell: false,
    });

    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    child.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout,
        stderr,
      });
    });

    child.on("error", (error) => {
      resolve({
        exitCode: 1,
        stdout,
        stderr: `${stderr}\n${error.message}`.trim(),
      });
    });
  });
}

export async function POST() {
  const npxCommand = process.platform === "win32" ? "npx.cmd" : "npx";
  const reportOutputDir = path.join(process.cwd(), "public", "playwright-report");

  const result = await runCommand(
    npxCommand,
    ["playwright", "test", "--reporter=html"],
    {
      PLAYWRIGHT_HTML_OPEN: "never",
      PLAYWRIGHT_HTML_OUTPUT_DIR: reportOutputDir,
    }
  );

  const response: RunResponse = {
    ok: result.exitCode === 0,
    fileName: "all generated tests",
    status: result.exitCode === 0 ? "passed" : "failed",
    command: "npx playwright test --reporter=html",
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    message:
      result.exitCode === 0
        ? "Playwright tests completed. HTML report opened in a new tab."
        : "Playwright tests completed with failures. HTML report opened in a new tab.",
    errors: result.exitCode === 0 ? [] : ["One or more Playwright tests failed."],
    htmlReportUrl: `/playwright-report/index.html?ts=${Date.now()}`,
  };

  return NextResponse.json(response, {
    status: result.exitCode === 0 ? 200 : 200,
  });
}