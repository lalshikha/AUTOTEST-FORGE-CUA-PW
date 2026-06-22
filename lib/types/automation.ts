export type ScenarioMode = "smoke" | "crawl";

export type ScanPageActionGroup = {
  pageUrl: string;
  links: string[];
  buttons: string[];
};

export type ScanRequest = {
  targetUrl: string;
  scenarioMode: ScenarioMode;
};

export type ScanResponse = {
  ok: boolean;
  runId: string;
  targetUrl: string;
  inputTargetUrl: string;
  firstNavigationFinalUrl: string;
  scenarioMode: ScenarioMode;
  status: "completed" | "failed";
  message: string;
  discoveredPages: number;
  discoveredActions: number;
  pageTitle: string;
  visitedPages: string[];
  ctaCandidates: string[];
  pageActionGroups: ScanPageActionGroup[];
  errors: string[];
};

export type NormalizeVisitedPagesResponse = {
  ok: boolean;
  originalCount: number;
  normalizedCount: number;
  visitedPages: string[];
  removedUrls: string[];
  message: string;
  errors: string[];
};

export type BddGenerateResponse = {
  ok: boolean;
  fileName: string;
  featureName: string;
  targetUrl: string;
  featureText: string;
  scenarioCount: number;
  message: string;
  errors: string[];
};

export type SaveBddResponse = {
  ok: boolean;
  saved: boolean;
  fileName: string;
  filePath: string;
  message: string;
  errors: string[];
};

export type BddFileListResponse = {
  ok: boolean;
  files: string[];
  message: string;
  errors: string[];
};

export type BddFileContentResponse = {
  ok: boolean;
  fileName: string;
  filePath: string;
  featureText: string;
  message: string;
  errors: string[];
};

export type BddToPwGenerateResponse = {
  ok: boolean;
  command: string;
  outputDirectory: string;
  generatedFiles: string[];
  missingStepSnippets: string[];
  stdout: string;
  stderr: string;
  message: string;
  errors: string[];
};

export type ApproveMissingStepsResponse = {
  ok: boolean;
  filePath: string;
  appendedSnippets: string[];
  skippedSnippets: string[];
  message: string;
  errors: string[];
};

export type RunResponse = {
  ok: boolean;
  fileName: string;
  status: "passed" | "failed";
  command: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  htmlReportPath: string;
  htmlReportUrl: string;
  playwrightHtmlReportPath: string;
  message: string;
  errors: string[];
  htmlReportUrl?: string;
};