import { spawn } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";

import type { BddToPwGenerateResponse } from "@/lib/types/automation";

const GENERATED_DIR = path.join(process.cwd(), ".features-gen");

function buildCommand() {
  if (process.platform === "win32") {
    return {
      command: "cmd.exe",
      args: ["/d", "/s", "/c", "npx bddgen --config playwright.config.ts"],
      printable: "cmd.exe /d /s /c npx bddgen --config playwright.config.ts"
    };
  }

  return {
    command: "npx",
    args: ["bddgen", "--config", "playwright.config.ts"],
    printable: "npx bddgen --config playwright.config.ts"
  };
}

async function runProcess(command: string, args: string[], cwd: string) {
  return new Promise<{ exitCode: number; stdout: string; stderr: string }>(
    (resolve, reject) => {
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

async function listGeneratedPwFiles(dir: string): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const entries = await readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && /\.(spec|test)\.(ts|js)$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function extractMissingStepSnippets(output: string): string[] {
  const snippets: string[] = [];
  const normalized = output.replace(/\r\n/g, "\n");

  const regex =
    /((?:Given|When|Then|And|But)\(\s*['"`].+?[\s\S]*?\}\);)/g;

  const matches = normalized.match(regex);

  if (!matches) {
    return [];
  }

  for (const match of matches) {
    const cleaned = match.trim();
    if (!snippets.includes(cleaned)) {
      snippets.push(cleaned);
    }
  }

  return snippets;
}

export async function generatePlaywrightFromBdd(): Promise<BddToPwGenerateResponse> {
  try {
    const commandParts = buildCommand();
    const result = await runProcess(
      commandParts.command,
      commandParts.args,
      process.cwd()
    );

    const generatedFiles = await listGeneratedPwFiles(GENERATED_DIR);
    const combinedOutput = `${result.stdout}\n${result.stderr}`;
    const missingStepSnippets = extractMissingStepSnippets(combinedOutput);

    if (result.exitCode === 0) {
      return {
        ok: true,
        command: commandParts.printable,
        outputDirectory: GENERATED_DIR,
        generatedFiles,
        missingStepSnippets,
        stdout: result.stdout,
        stderr: result.stderr,
        message: `Generated ${generatedFiles.length} Playwright test file(s) from BDD.`,
        errors: []
      };
    }

    return {
      ok: false,
      command: commandParts.printable,
      outputDirectory: GENERATED_DIR,
      generatedFiles,
      missingStepSnippets,
      stdout: result.stdout,
      stderr: result.stderr,
      message:
        missingStepSnippets.length > 0
          ? `BDD to Playwright generation failed because ${missingStepSnippets.length} step definition(s) are missing.`
          : "BDD to Playwright generation failed.",
      errors: [
        result.stderr.trim() || result.stdout.trim() || "bddgen exited with a non-zero status."
      ]
    };
  } catch (error) {
    return {
      ok: false,
      command: "",
      outputDirectory: GENERATED_DIR,
      generatedFiles: [],
      missingStepSnippets: [],
      stdout: "",
      stderr: "",
      message: "Unable to run BDD to Playwright generation.",
      errors: [error instanceof Error ? error.message : "Unknown bddgen error."]
    };
  }
}