import { spawn } from "node:child_process";

import type { RunResponse } from "@/lib/types/automation";

function buildCommand(fileName?: string) {
  const trimmedFileName = fileName?.trim();

  if (process.platform === "win32") {
    const commandParts = ["npx", "playwright", "test"];

    if (trimmedFileName) {
      commandParts.push(trimmedFileName);
    }

    commandParts.push("--config", "playwright.config.ts");

    return {
      command: "cmd.exe",
      args: ["/d", "/s", "/c", commandParts.join(" ")],
      printable: `cmd.exe /d /s /c ${commandParts.join(" ")}`
    };
  }

  const args = ["playwright", "test"];

  if (trimmedFileName) {
    args.push(trimmedFileName);
  }

  args.push("--config", "playwright.config.ts");

  return {
    command: "npx",
    args,
    printable: `npx ${args.join(" ")}`
  };
}

async function runProcess(command: string, args: string[], cwd: string) {
  return new Promise<{ exitCode: number; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(command, args, {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        shell: false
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
          stderr
        });
      });
    }
  );
}

export async function runPlaywrightTests(
  fileName?: string
): Promise<RunResponse> {
  try {
    const commandParts = buildCommand(fileName);
    const result = await runProcess(
      commandParts.command,
      commandParts.args,
      process.cwd()
    );

    return {
      ok: result.exitCode === 0,
      fileName: fileName?.trim() || "all generated tests",
      status: result.exitCode === 0 ? "passed" : "failed",
      command: commandParts.printable,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      message:
        result.exitCode === 0
          ? "Playwright tests completed successfully."
          : "Playwright tests failed.",
      errors:
        result.exitCode === 0
          ? []
          : [
              result.stderr.trim() ||
                result.stdout.trim() ||
                "Playwright test run failed."
            ]
    };
  } catch (error) {
    return {
      ok: false,
      fileName: fileName?.trim() || "all generated tests",
      status: "failed",
      command: "",
      exitCode: 1,
      stdout: "",
      stderr: "",
      message: "Unable to run Playwright tests.",
      errors: [
        error instanceof Error ? error.message : "Unknown Playwright run error."
      ]
    };
  }
}