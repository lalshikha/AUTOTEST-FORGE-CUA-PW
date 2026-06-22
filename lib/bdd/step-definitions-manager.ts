import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const STEP_DEFINITIONS_PATH = path.join(
  process.cwd(),
  "lib",
  "bdd",
  "step-definitions.ts"
);

const FILE_HEADER = `import { createBdd } from "playwright-bdd";

const { Given, When, Then } = createBdd();
`;

function normalize(value: string) {
  return value.replace(/\r\n/g, "\n").trim();
}

function extractStepPatterns(source: string): string[] {
  const results: string[] = [];
  const regex = /\b(?:Given|When|Then|And|But)\(\s*(['"`])([\s\S]*?)\1\s*,/g;

  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(source)) !== null) {
    const pattern = match[2]?.trim();
    if (pattern && !results.includes(pattern)) {
      results.push(pattern);
    }
  }

  return results;
}

export type AppendApprovedStepSnippetsResult = {
  ok: boolean;
  filePath: string;
  appendedSnippets: string[];
  skippedSnippets: string[];
  message: string;
  errors: string[];
};

export async function appendApprovedStepSnippets(
  snippets: string[]
): Promise<AppendApprovedStepSnippetsResult> {
  try {
    const cleanedSnippets = Array.from(
      new Set(
        snippets
          .map((snippet) => normalize(snippet))
          .filter(Boolean)
      )
    );

    if (cleanedSnippets.length === 0) {
      return {
        ok: false,
        filePath: STEP_DEFINITIONS_PATH,
        appendedSnippets: [],
        skippedSnippets: [],
        message: "No approved step snippets were provided.",
        errors: ["Request did not include any snippets."]
      };
    }

    await mkdir(path.dirname(STEP_DEFINITIONS_PATH), { recursive: true });

    let fileContent = "";
    try {
      fileContent = await readFile(STEP_DEFINITIONS_PATH, "utf8");
    } catch {
      fileContent = FILE_HEADER;
    }

    fileContent = fileContent.replace(/\r\n/g, "\n");
    if (!fileContent.trim()) {
      fileContent = FILE_HEADER;
    }

    const existingPatterns = new Set(extractStepPatterns(fileContent));
    const appendedSnippets: string[] = [];
    const skippedSnippets: string[] = [];

    for (const snippet of cleanedSnippets) {
      const snippetPatterns = extractStepPatterns(snippet);

      if (snippetPatterns.length === 0) {
        skippedSnippets.push(snippet);
        continue;
      }

      const alreadyExists = snippetPatterns.every((pattern) =>
        existingPatterns.has(pattern)
      );

      if (alreadyExists) {
        skippedSnippets.push(snippet);
        continue;
      }

      fileContent = `${fileContent.trimEnd()}\n\n${snippet}\n`;
      appendedSnippets.push(snippet);

      for (const pattern of snippetPatterns) {
        existingPatterns.add(pattern);
      }
    }

    await writeFile(STEP_DEFINITIONS_PATH, fileContent, "utf8");

    return {
      ok: true,
      filePath: STEP_DEFINITIONS_PATH,
      appendedSnippets,
      skippedSnippets,
      message: `Appended ${appendedSnippets.length} new step definition snippet(s).`,
      errors: []
    };
  } catch (error) {
    return {
      ok: false,
      filePath: STEP_DEFINITIONS_PATH,
      appendedSnippets: [],
      skippedSnippets: [],
      message: "Unable to append approved step snippets.",
      errors: [error instanceof Error ? error.message : "Unknown append error."]
    };
  }
}