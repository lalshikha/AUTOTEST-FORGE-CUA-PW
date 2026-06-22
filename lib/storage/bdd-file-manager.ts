import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const BDD_DIR = path.join(process.cwd(), "bdd-generated");

function normalizeFileName(fileName: string) {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  return cleaned.endsWith(".feature") ? cleaned : `${cleaned}.feature`;
}

export async function ensureBddDir() {
  await mkdir(BDD_DIR, { recursive: true });
  return BDD_DIR;
}

export async function listBddFiles() {
  await ensureBddDir();
  const entries = await readdir(BDD_DIR, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

export async function readBddFile(fileName: string) {
  await ensureBddDir();
  const normalizedFileName = normalizeFileName(fileName);
  const filePath = path.join(BDD_DIR, normalizedFileName);
  const featureText = await readFile(filePath, "utf8");

  return {
    fileName: normalizedFileName,
    filePath,
    featureText
  };
}

export async function updateBddFile(input: {
  fileName: string;
  featureText: string;
}) {
  await ensureBddDir();
  const normalizedFileName = normalizeFileName(input.fileName);
  const filePath = path.join(BDD_DIR, normalizedFileName);

  await writeFile(filePath, input.featureText, "utf8");

  return {
    fileName: normalizedFileName,
    filePath
  };
}