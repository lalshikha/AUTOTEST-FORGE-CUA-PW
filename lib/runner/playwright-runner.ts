import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { RunResponse } from "@/lib/types/automation";

function normalizeFileName(fileName: string) {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  return cleaned.endsWith(".spec.ts") ? cleaned : `${cleaned}.spec.ts`;
}

function toPlaywrightRelativePath(fileName: string) {
  return `generated-tests/${fileName}`.replace(/\\/g, "/");
}

function buildCommand(specRelativePath: string) {
  if (process.platform === "win32") {
    return {
      command: "cmd.exe",
      args: ["/c", "npx", "playwright", "test", specRelativePath, "--project=chromium"],
      printable: `cmd.exe /c npx playwright test "${specRelativePath}" --project=chromium`
    };
  }

  return {
    command: "npx",
    args: ["playwright", "test", specRelativePath, "--project=chromium"],
    printable: `npx playwright test "${specRelativePath}" --project=chromium`
  };
}

async function runProcess(
  command: string,
  args: string[],
  cwd: string
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout,
        stderr
      });
    });
  });
}

export async function runGeneratedPlaywrightSpec(input: {
  fileName: string;
  specCode: string;
}): Promise<RunResponse> {
  const fileName = normalizeFileName(input.fileName);
  const testsDir = path.join(process.cwd(), "generated-tests");
  const filePath = path.join(testsDir, fileName);
  const specRelativePath = toPlaywrightRelativePath(fileName);
  const commandParts = buildCommand(specRelativePath);

  await mkdir(testsDir, { recursive: true });
  await writeFile(filePath, input.specCode, "utf8");

  try {
    const result = await runProcess(
      commandParts.command,
      commandParts.args,
      process.cwd()
    );

    if (result.exitCode === 0) {
      return {
        ok: true,
        fileName,
        status: "passed",
        command: commandParts.printable,
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        message: "Playwright test run completed successfully.",
        errors: []
      };
    }

    return {
      ok: false,
      fileName,
      status: "failed",
      command: commandParts.printable,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      message: "Playwright test run failed.",
      errors: [
        result.stderr.trim() || result.stdout.trim() || "Playwright exited with a non-zero status."
      ]
    };
  } catch (error) {
    return {
      ok: false,
      fileName,
      status: "failed",
      command: commandParts.printable,
      exitCode: 1,
      stdout: "",
      stderr: "",
      message: "Playwright test run failed before execution completed.",
      errors: [error instanceof Error ? error.message : "Unknown runner error."]
    };
  }
}