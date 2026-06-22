import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { SaveBddResponse } from "@/lib/types/automation";

function normalizeFileName(fileName: string) {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  return cleaned.endsWith(".feature") ? cleaned : `${cleaned}.feature`;
}

export async function saveBddFeatureToDisk(input: {
  fileName: string;
  featureText: string;
}): Promise<SaveBddResponse> {
  try {
    const fileName = normalizeFileName(input.fileName);
    const outputDir = path.join(process.cwd(), "bdd-generated");
    const filePath = path.join(outputDir, fileName);

    await mkdir(outputDir, { recursive: true });
    await writeFile(filePath, input.featureText, "utf8");

    return {
      ok: true,
      saved: true,
      fileName,
      filePath,
      message: "BDD feature file saved locally.",
      errors: []
    };
  } catch (error) {
    return {
      ok: false,
      saved: false,
      fileName: input.fileName,
      filePath: "",
      message: "Unable to save BDD feature file.",
      errors: [error instanceof Error ? error.message : "Unknown save error."]
    };
  }
}