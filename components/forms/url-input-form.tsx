"use client";

import { useEffect, useMemo, useState } from "react";

import type {
  ApproveMissingStepsResponse,
  BddFileContentResponse,
  BddFileListResponse,
  BddGenerateResponse,
  BddToPwGenerateResponse,
  NormalizeVisitedPagesResponse,
  RunResponse,
  SaveBddResponse,
  ScanResponse,
  ScenarioMode,
} from "@/lib/types/automation";

function toMultilineText(values: string[]): string {
  return values.join("\n");
}

function fromMultilineText(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function UrlInputForm() {
  const [targetUrl, setTargetUrl] = useState("");
  const [scenarioMode, setScenarioMode] = useState<ScenarioMode>("smoke");
  const [message, setMessage] = useState("Ready to scan a public website.");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [bddResult, setBddResult] = useState<BddGenerateResponse | null>(null);
  const [saveBddResult, setSaveBddResult] = useState<SaveBddResponse | null>(null);
  const [pwFromBddResult, setPwFromBddResult] = useState<BddToPwGenerateResponse | null>(null);
  const [approveMissingStepsResult, setApproveMissingStepsResult] = useState<ApproveMissingStepsResponse | null>(null);
  const [runPwResult, setRunPwResult] = useState<RunResponse | null>(null);
  const [normalizeVisitedPagesResult, setNormalizeVisitedPagesResult] = useState<NormalizeVisitedPagesResponse | null>(null);
  const [savedBddFiles, setSavedBddFiles] = useState<string[]>([]);
  const [selectedBddFile, setSelectedBddFile] = useState("");
  const [loadedBddFile, setLoadedBddFile] = useState<BddFileContentResponse | null>(null);
  const [generatedFeatureText, setGeneratedFeatureText] = useState("");
  const [editableFeatureText, setEditableFeatureText] = useState("");
  const [editableVisitedPagesText, setEditableVisitedPagesText] = useState("");
  const [selectedMissingStepSnippets, setSelectedMissingStepSnippets] = useState<string[]>([]);

  const normalizedUrl = useMemo(() => targetUrl.trim(), [targetUrl]);

  async function refreshSavedBddFiles() {
    try {
      const response = await fetch("/api/bdd-files", { method: "GET" });
      const data = (await response.json()) as BddFileListResponse;
      if (response.ok && data.ok) {
        setSavedBddFiles(data.files ?? []);
      }
    } catch {
      // silent refresh failure
    }
  }

  useEffect(() => {
    void refreshSavedBddFiles();
  }, []);

  useEffect(() => {
    const snippets = pwFromBddResult?.missingStepSnippets ?? [];
    setSelectedMissingStepSnippets(snippets);
  }, [pwFromBddResult]);

  async function handleScan() {
    if (!normalizedUrl) {
      setMessage("Enter a public URL before continuing.");
      setScanResult(null);
      return;
    }

    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        setMessage("Only http and https URLs are allowed.");
        setScanResult(null);
        return;
      }
    } catch {
      setMessage("Enter a valid http or https URL.");
      setScanResult(null);
      return;
    }

    setIsSubmitting(true);
    setMessage("Submitting scan request...");
    setScanResult(null);
    setBddResult(null);
    setSaveBddResult(null);
    setPwFromBddResult(null);
    setApproveMissingStepsResult(null);
    setRunPwResult(null);
    setNormalizeVisitedPagesResult(null);
    setLoadedBddFile(null);
    setGeneratedFeatureText("");
    setEditableFeatureText("");
    setEditableVisitedPagesText("");
    setSelectedBddFile("");
    setSelectedMissingStepSnippets([]);

    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUrl: normalizedUrl, scenarioMode }),
      });

      const responseText = await response.text();
      const data = JSON.parse(responseText) as ScanResponse;
      const normalizedData: ScanResponse = {
        ...data,
        targetUrl: normalizedUrl,
        inputTargetUrl: normalizedUrl,
        firstNavigationFinalUrl: data.firstNavigationFinalUrl ?? "",
        pageTitle: data.pageTitle ?? "",
        visitedPages: data.visitedPages ?? [],
        ctaCandidates: data.ctaCandidates ?? [],
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Scan request failed.");
        setScanResult(normalizedData);
        setEditableVisitedPagesText(toMultilineText(normalizedData.visitedPages));
        return;
      }

      setMessage(`${normalizedData.message} Review and edit Visited pages editable before generating BDD.`);
      setScanResult(normalizedData);
      setEditableVisitedPagesText(toMultilineText(normalizedData.visitedPages));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call scan API. ${errorMessage}`);
      const failedResponse: ScanResponse = {
        ok: false,
        runId: "",
        targetUrl: normalizedUrl,
        inputTargetUrl: normalizedUrl,
        firstNavigationFinalUrl: "",
        scenarioMode,
        status: "failed",
        message: "Unable to call scan API.",
        discoveredPages: 0,
        discoveredActions: 0,
        pageTitle: "",
        visitedPages: [],
        ctaCandidates: [],
        errors: [errorMessage],
      };
      setScanResult(failedResponse);
      setEditableVisitedPagesText("");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSaveVisitedPages() {
    if (!scanResult) {
      setMessage("Run a scan before updating visited pages.");
      return;
    }

    const updatedVisitedPages = fromMultilineText(editableVisitedPagesText);
    setScanResult({
      ...scanResult,
      visitedPages: updatedVisitedPages,
      discoveredPages: updatedVisitedPages.length,
    });
    setMessage(`Saved ${updatedVisitedPages.length} visited pages in the editable list.`);
  }

  async function handleNormalizeVisitedPages() {
    const rawVisitedPages = fromMultilineText(editableVisitedPagesText);
    if (rawVisitedPages.length === 0) {
      setMessage("The Visited pages editable field is empty.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Normalizing visited pages...");
    setNormalizeVisitedPagesResult(null);

    try {
      const response = await fetch("/api/normalize-visited-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitedPages: rawVisitedPages }),
      });

      const data = (await response.json()) as NormalizeVisitedPagesResponse;
      const normalizedData: NormalizeVisitedPagesResponse = {
        ...data,
        visitedPages: data.visitedPages ?? [],
        removedUrls: data.removedUrls ?? [],
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Normalize visited pages request failed.");
        setNormalizeVisitedPagesResult(normalizedData);
        return;
      }

      setEditableVisitedPagesText(toMultilineText(normalizedData.visitedPages));
      setNormalizeVisitedPagesResult(normalizedData);
      if (scanResult) {
        setScanResult({
          ...scanResult,
          visitedPages: normalizedData.visitedPages,
          discoveredPages: normalizedData.visitedPages.length,
        });
      }
      setMessage(`${normalizedData.message} Review the cleaned list, then click Save visited pages.`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call normalize-visited-pages API. ${errorMessage}`);
      setNormalizeVisitedPagesResult({
        ok: false,
        originalCount: 0,
        normalizedCount: 0,
        visitedPages: [],
        removedUrls: [],
        message: "Unable to call normalize-visited-pages API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGenerateBdd() {
    if (!scanResult?.ok) {
      setMessage("Run a successful scan before generating BDD.");
      return;
    }

    const currentVisitedPages = fromMultilineText(editableVisitedPagesText);
    if (currentVisitedPages.length === 0) {
      setMessage("Add at least one valid page in Visited pages editable before generating BDD.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Generating BDD feature file...");
    setBddResult(null);
    setSaveBddResult(null);
    setPwFromBddResult(null);
    setApproveMissingStepsResult(null);
    setRunPwResult(null);
    setGeneratedFeatureText("");
    setSelectedMissingStepSnippets([]);

    try {
      const response = await fetch("/api/generate-bdd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUrl: scanResult.inputTargetUrl || scanResult.targetUrl,
          pageTitle: scanResult.pageTitle,
          visitedPages: currentVisitedPages,
          ctaCandidates: scanResult.ctaCandidates ?? [],
        }),
      });

      const responseText = await response.text();
      const data = JSON.parse(responseText) as BddGenerateResponse;
      const normalizedData: BddGenerateResponse = {
        ...data,
        featureText: data.featureText ?? "",
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "BDD generation request failed.");
        setBddResult(normalizedData);
        return;
      }

      setBddResult(normalizedData);
      setGeneratedFeatureText(normalizedData.featureText);
      setMessage(`${normalizedData.message} Next click Save BDD, then Load saved BDD, then edit only in Editable saved BDD.`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call generate-bdd API. ${errorMessage}`);
      setBddResult({
        ok: false,
        fileName: "",
        featureName: "",
        targetUrl: scanResult.targetUrl,
        featureText: "",
        scenarioCount: 0,
        message: "Unable to call generate-bdd API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveBdd() {
    if (!bddResult?.ok || !bddResult.fileName || !generatedFeatureText.trim()) {
      setMessage("Generate the BDD feature file before saving.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Saving generated BDD feature file locally...");
    setSaveBddResult(null);
    setApproveMissingStepsResult(null);
    setRunPwResult(null);

    try {
      const response = await fetch("/api/save-bdd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: bddResult.fileName, featureText: generatedFeatureText }),
      });

      const responseText = await response.text();
      const data = JSON.parse(responseText) as SaveBddResponse;
      const normalizedData: SaveBddResponse = {
        ...data,
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Save BDD request failed.");
        setSaveBddResult(normalizedData);
        return;
      }

      setMessage(`${normalizedData.message} Next choose the file in Saved BDD files, click Load saved BDD, then edit in Editable saved BDD.`);
      setSaveBddResult(normalizedData);
      await refreshSavedBddFiles();
      setSelectedBddFile(normalizedData.fileName);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call save-bdd API. ${errorMessage}`);
      setSaveBddResult({
        ok: false,
        saved: false,
        fileName: bddResult.fileName,
        filePath: "",
        message: "Unable to call save-bdd API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLoadSavedBdd() {
    if (!selectedBddFile) {
      setMessage("Select a saved BDD file first.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Loading saved BDD file...");

    try {
      const response = await fetch(`/api/bdd-file?fileName=${encodeURIComponent(selectedBddFile)}`, {
        method: "GET",
      });
      const data = (await response.json()) as BddFileContentResponse;
      const normalizedData: BddFileContentResponse = {
        ...data,
        featureText: data.featureText ?? "",
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Load BDD file request failed.");
        setLoadedBddFile(normalizedData);
        return;
      }

      setMessage("Saved BDD file loaded. Edit only in Editable saved BDD, then click Save edited BDD.");
      setLoadedBddFile(normalizedData);
      setEditableFeatureText(normalizedData.featureText);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call BDD file API. ${errorMessage}`);
      setLoadedBddFile({
        ok: false,
        fileName: selectedBddFile,
        filePath: "",
        featureText: "",
        message: "Unable to call BDD file API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveEditedBdd() {
    const fileNameToSave = loadedBddFile?.fileName || selectedBddFile || bddResult?.fileName;
    if (!fileNameToSave) {
      setMessage("Load or generate a BDD file before saving edits.");
      return;
    }
    if (!editableFeatureText.trim()) {
      setMessage("The Editable saved BDD field is empty.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Saving updated BDD file...");
    setSaveBddResult(null);
    setRunPwResult(null);

    try {
      const response = await fetch("/api/bdd-file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: fileNameToSave, featureText: editableFeatureText }),
      });

      const data = (await response.json()) as SaveBddResponse;
      const normalizedData: SaveBddResponse = {
        ...data,
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Save edited BDD failed.");
        setSaveBddResult(normalizedData);
        return;
      }

      setMessage(`${normalizedData.message} Next click Generate PW from BDD.`);
      setSaveBddResult(normalizedData);
      await refreshSavedBddFiles();
      setSelectedBddFile(normalizedData.fileName);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to save edited BDD file. ${errorMessage}`);
      setSaveBddResult({
        ok: false,
        saved: false,
        fileName: fileNameToSave,
        filePath: "",
        message: "Unable to save edited BDD file.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGeneratePwFromBdd() {
    setIsSubmitting(true);
    setMessage("Generating Playwright tests from saved BDD files...");
    setPwFromBddResult(null);
    setApproveMissingStepsResult(null);
    setRunPwResult(null);
    setSelectedMissingStepSnippets([]);

    try {
      const response = await fetch("/api/generate-pw-from-bdd", { method: "POST" });
      const data = (await response.json()) as BddToPwGenerateResponse;
      const normalizedData: BddToPwGenerateResponse = {
        ...data,
        generatedFiles: data.generatedFiles ?? [],
        missingStepSnippets: data.missingStepSnippets ?? [],
        stdout: data.stdout ?? "",
        stderr: data.stderr ?? "",
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "BDD to Playwright generation failed.");
        setPwFromBddResult(normalizedData);
        return;
      }

      setMessage(
        normalizedData.message
          ? `${normalizedData.message} Next click Run PW tests if no missing steps are shown.`
          : "Generation complete. Next click Run PW tests if no missing steps are shown.",
      );
      setPwFromBddResult(normalizedData);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call generate-pw-from-bdd API. ${errorMessage}`);
      setPwFromBddResult({
        ok: false,
        command: "",
        outputDirectory: "",
        generatedFiles: [],
        missingStepSnippets: [],
        stdout: "",
        stderr: "",
        message: "Unable to call generate-pw-from-bdd API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleApproveMissingSteps() {
    if (selectedMissingStepSnippets.length === 0) {
      setMessage("Select at least one missing step snippet to append.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Appending approved step snippets...");
    setApproveMissingStepsResult(null);
    setRunPwResult(null);

    try {
      const response = await fetch("/api/approve-missing-steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snippets: selectedMissingStepSnippets }),
      });

      const data = (await response.json()) as ApproveMissingStepsResponse;
      const normalizedData: ApproveMissingStepsResponse = {
        ...data,
        appendedSnippets: data.appendedSnippets ?? [],
        skippedSnippets: data.skippedSnippets ?? [],
        errors: data.errors ?? [],
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Appending missing step snippets failed.");
        setApproveMissingStepsResult(normalizedData);
        return;
      }

      setMessage(`${normalizedData.message} Next click Generate PW from BDD again.`);
      setApproveMissingStepsResult(normalizedData);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call approve-missing-steps API. ${errorMessage}`);
      setApproveMissingStepsResult({
        ok: false,
        filePath: "",
        appendedSnippets: [],
        skippedSnippets: [],
        message: "Unable to call approve-missing-steps API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRunPwTests() {
    setIsSubmitting(true);
    setMessage("Running Playwright tests...");
    setRunPwResult(null);

    try {
      const response = await fetch("/api/run-pw-tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      const data = (await response.json()) as RunResponse & { htmlReportUrl?: string };
      const normalizedData: RunResponse & { htmlReportUrl?: string } = {
        ...data,
        stdout: data.stdout ?? "",
        stderr: data.stderr ?? "",
        errors: data.errors ?? [],
        htmlReportUrl: data?.htmlReportUrl ?? "",
      };

      if (!response.ok || !data.ok) {
        setMessage(normalizedData.message || "Playwright test run failed.");
        setRunPwResult(normalizedData);
        return;
      }

      setMessage(
        normalizedData.htmlReportUrl
          ? `${normalizedData.message} HTML report is ready.`
          : normalizedData.message,
      );
      setRunPwResult(normalizedData);

      if (normalizedData.htmlReportUrl && typeof window !== "undefined") {
        window.open(normalizedData.htmlReportUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown client error.";
      setMessage(`Unable to call run-pw-tests API. ${errorMessage}`);
      setRunPwResult({
        ok: false,
        fileName: "all generated tests",
        status: "failed",
        command: "",
        exitCode: 1,
        stdout: "",
        stderr: "",
        message: "Unable to call run-pw-tests API.",
        errors: [errorMessage],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const scanErrors = scanResult?.errors ?? [];
  const bddErrors = bddResult?.errors ?? [];
  const saveBddErrors = saveBddResult?.errors ?? [];
  const loadedBddErrors = loadedBddFile?.errors ?? [];
  const pwFromBddErrors = pwFromBddResult?.errors ?? [];
  const generatedPwFiles = pwFromBddResult?.generatedFiles ?? [];
  const missingStepSnippets = pwFromBddResult?.missingStepSnippets ?? [];
  const approveMissingStepsErrors = approveMissingStepsResult?.errors ?? [];
  const appendedMissingStepSnippets = approveMissingStepsResult?.appendedSnippets ?? [];
  const skippedMissingStepSnippets = approveMissingStepsResult?.skippedSnippets ?? [];
  const runPwErrors = runPwResult?.errors ?? [];
  const normalizeVisitedPagesErrors = normalizeVisitedPagesResult?.errors ?? [];
  const removedVisitedUrls = normalizeVisitedPagesResult?.removedUrls ?? [];
  const ctaCandidates = scanResult?.ctaCandidates ?? [];
  const canRunPwTests = !isSubmitting && !!pwFromBddResult?.ok && (pwFromBddResult?.missingStepSnippets?.length ?? 0) === 0;

  return (
    <div className="form-stack">
      <div className="field-group">
        <label className="field-label" htmlFor="targetUrl">Public website URL</label>
        <input id="targetUrl" name="targetUrl" type="url" className="text-input" placeholder="https://example.com" value={targetUrl} onChange={(event) => setTargetUrl(event.target.value)} autoComplete="off" aria-describedby="targetUrlHint" />
        <p className="field-hint" id="targetUrlHint">Start with public, no-login pages only. Example: homepage, pricing, docs, contact page, or other anonymous user flows.</p>
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="scenarioMode">Scenario mode</label>
        <select id="scenarioMode" name="scenarioMode" className="select-input" value={scenarioMode} onChange={(event) => setScenarioMode(event.target.value as ScenarioMode)} aria-describedby="scenarioModeHint">
          <option value="smoke">Smoke - core public journey checks</option>
          <option value="crawl">Crawl - broader public page discovery</option>
        </select>
        <p className="field-hint" id="scenarioModeHint">Smoke mode is the better starting point because it keeps generated scenarios focused and easy to review.</p>
      </div>

      <div className="action-row">
        <button type="button" className="btn btn-primary" onClick={() => void handleScan()} disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting ? "Scanning..." : "Scan website"}</button>
        <button type="button" className="btn btn-secondary" onClick={() => void handleNormalizeVisitedPages()} disabled={isSubmitting || !editableVisitedPagesText.trim()}>Normalize visited pages</button>
        <button type="button" className="btn btn-secondary" onClick={handleSaveVisitedPages} disabled={isSubmitting || !scanResult}>Save visited pages</button>
        <button type="button" className="btn btn-secondary" onClick={() => void handleGenerateBdd()} disabled={isSubmitting || !scanResult?.ok}>Generate BDD</button>
        <button type="button" className="btn btn-secondary" onClick={() => void handleSaveBdd()} disabled={isSubmitting || !bddResult?.ok || !generatedFeatureText.trim()}>Save BDD</button>
        <button type="button" className="btn btn-secondary" onClick={() => void handleGeneratePwFromBdd()} disabled={isSubmitting || savedBddFiles.length === 0}>Generate PW from BDD</button>
        <button type="button" className="btn btn-secondary" onClick={() => void handleRunPwTests()} disabled={!canRunPwTests}>Run PW tests</button>
      </div>

      <div className={`inline-alert ${scanResult?.ok || bddResult?.ok || saveBddResult?.ok || loadedBddFile?.ok || pwFromBddResult?.ok || approveMissingStepsResult?.ok || runPwResult?.ok || normalizeVisitedPagesResult?.ok ? "inline-alert--success" : "inline-alert--error"}`} role="status" aria-live="polite">
        <div>
          <p className="inline-alert__title">Status</p>
          <p className="inline-alert__text">{message}</p>
        </div>
      </div>

      {scanResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Run ID</span><p className="status-value">{scanResult.runId || "Not assigned"}</p></div>
        <div className="status-item"><span className="status-label">Target URL</span><p className="status-value">{scanResult.inputTargetUrl || scanResult.targetUrl || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">First navigation final URL</span><p className="status-value">{scanResult.firstNavigationFinalUrl || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Scenario mode</span><p className="status-value">{scanResult.scenarioMode}</p></div>
        <div className="status-item"><span className="status-label">Status</span><p className="status-value">{scanResult.status}</p></div>
        <div className="status-item"><span className="status-label">Page title</span><p className="status-value">{scanResult.pageTitle || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Discovered pages</span><p className="status-value">{scanResult.discoveredPages}</p></div>
        <div className="status-item"><span className="status-label">Discovered actions</span><p className="status-value">{scanResult.discoveredActions}</p></div>
        <div className="status-item"><span className="status-label">Visited pages editable</span><div className="status-value"><p className="field-hint" style={{ marginBottom: "0.5rem" }}>Edit this list before BDD generation. One URL per line.</p><textarea className="code-output" value={editableVisitedPagesText} onChange={(event) => setEditableVisitedPagesText(event.target.value)} rows={14} spellCheck={false} placeholder="One visited URL per line." /></div></div>
        <div className="status-item"><span className="status-label">CTA candidates</span><div className="status-value">{ctaCandidates.length > 0 ? <ul className="simple-list">{ctaCandidates.map((cta, index) => <li key={`${cta}-${index}`}>{cta}</li>)}</ul> : "No CTA candidates found."}</div></div>
        <div className="status-item"><span className="status-label">Errors</span><div className="status-value">{scanErrors.length > 0 ? <ul className="simple-list">{scanErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No validation or processing errors."}</div></div>
      </div> : null}

      {normalizeVisitedPagesResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Visited pages original count</span><p className="status-value">{normalizeVisitedPagesResult.originalCount}</p></div>
        <div className="status-item"><span className="status-label">Visited pages normalized count</span><p className="status-value">{normalizeVisitedPagesResult.normalizedCount}</p></div>
        <div className="status-item"><span className="status-label">Removed visited URLs</span><div className="status-value">{removedVisitedUrls.length > 0 ? <ul className="simple-list">{removedVisitedUrls.map((url, index) => <li key={`${url}-${index}`}>{url}</li>)}</ul> : "No URLs removed."}</div></div>
        <div className="status-item"><span className="status-label">Normalize errors</span><div className="status-value">{normalizeVisitedPagesErrors.length > 0 ? <ul className="simple-list">{normalizeVisitedPagesErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No normalization errors."}</div></div>
      </div> : null}

      {bddResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Feature name</span><p className="status-value">{bddResult.featureName || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Feature file</span><p className="status-value">{bddResult.fileName || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Scenario count</span><p className="status-value">{bddResult.scenarioCount}</p></div>
        <div className="status-item"><span className="status-label">Generated BDD feature</span><div className="status-value"><p className="field-hint" style={{ marginBottom: "0.5rem" }}>This is a generated draft. Do not edit here if you want changes to persist. Use <strong>Save BDD</strong>, then <strong>Load saved BDD</strong>, then edit only in <strong>Editable saved BDD</strong>.</p><textarea className="code-output" value={generatedFeatureText} readOnly rows={18} spellCheck={false} /></div></div>
        <div className="status-item"><span className="status-label">BDD generation errors</span><div className="status-value">{bddErrors.length > 0 ? <ul className="simple-list">{bddErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No BDD generation errors."}</div></div>
      </div> : null}

      {saveBddResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Saved</span><p className="status-value">{saveBddResult.saved ? "yes" : "no"}</p></div>
        <div className="status-item"><span className="status-label">Saved file</span><p className="status-value">{saveBddResult.fileName || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Saved path</span><p className="status-value">{saveBddResult.filePath || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Save errors</span><div className="status-value">{saveBddErrors.length > 0 ? <ul className="simple-list">{saveBddErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No save errors."}</div></div>
      </div> : null}

      <div className="status-list">
        <div className="status-item"><span className="status-label">Saved BDD files</span><div className="status-value"><div className="field-group"><select className="select-input" value={selectedBddFile} onChange={(event) => setSelectedBddFile(event.target.value)}><option value="">Select a saved feature file</option>{savedBddFiles.map((fileName, index) => <option key={`${fileName}-${index}`} value={fileName}>{fileName}</option>)}</select></div><div className="action-row"><button type="button" className="btn btn-secondary" onClick={() => void handleLoadSavedBdd()} disabled={isSubmitting || !selectedBddFile}>Load saved BDD</button><button type="button" className="btn btn-secondary" onClick={() => void handleSaveEditedBdd()} disabled={isSubmitting || !editableFeatureText.trim()}>Save edited BDD</button></div></div></div>
        <div className="status-item"><span className="status-label">Editable saved BDD</span><div className="status-value"><p className="field-hint" style={{ marginBottom: "0.5rem" }}>Edit only here after clicking <strong>Load saved BDD</strong>. Then click <strong>Save edited BDD</strong>.</p><textarea className="code-output" value={editableFeatureText} onChange={(event) => setEditableFeatureText(event.target.value)} rows={18} spellCheck={false} placeholder="Load a saved BDD file first, then edit it here." /></div></div>
        <div className="status-item"><span className="status-label">Loaded file path</span><p className="status-value">{loadedBddFile?.filePath || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Load errors</span><div className="status-value">{loadedBddErrors.length > 0 ? <ul className="simple-list">{loadedBddErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No load errors."}</div></div>
      </div>

      {pwFromBddResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">BDD to PW command</span><p className="status-value">{pwFromBddResult.command || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Generated PW output folder</span><p className="status-value">{pwFromBddResult.outputDirectory || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Generated PW files</span><div className="status-value">{generatedPwFiles.length > 0 ? <ul className="simple-list">{generatedPwFiles.map((fileName, index) => <li key={`${fileName}-${index}`}>{fileName}</li>)}</ul> : "No Playwright files generated."}</div></div>
        <div className="status-item"><span className="status-label">Missing step snippets</span><div className="status-value">{missingStepSnippets.length > 0 ? <div className="form-stack"><div className="action-row"><button type="button" className="btn btn-secondary" onClick={() => setSelectedMissingStepSnippets(missingStepSnippets)} disabled={isSubmitting}>Select all</button><button type="button" className="btn btn-secondary" onClick={() => setSelectedMissingStepSnippets([])} disabled={isSubmitting}>Clear selection</button><button type="button" className="btn btn-primary" onClick={() => void handleApproveMissingSteps()} disabled={isSubmitting || selectedMissingStepSnippets.length === 0}>Append approved snippets</button></div>{missingStepSnippets.map((snippet, index) => { const checked = selectedMissingStepSnippets.includes(snippet); return <label key={`${snippet}-${index}`} className="field-group" style={{ display: "block" }}><div className="action-row" style={{ marginBottom: "0.5rem" }}><input type="checkbox" checked={checked} onChange={(event) => { setSelectedMissingStepSnippets((current) => { if (event.target.checked) { return current.includes(snippet) ? current : [...current, snippet]; } return current.filter((item) => item !== snippet); }); }} /><span>Approve this snippet</span></div><textarea className="code-output" readOnly value={snippet} rows={8} spellCheck={false} /></label>; })}</div> : "No missing step snippets."}</div></div>
        <div className="status-item"><span className="status-label">bddgen stdout</span><div className="status-value"><textarea className="code-output" readOnly value={pwFromBddResult.stdout} rows={10} spellCheck={false} /></div></div>
        <div className="status-item"><span className="status-label">bddgen stderr</span><div className="status-value"><textarea className="code-output" readOnly value={pwFromBddResult.stderr} rows={8} spellCheck={false} /></div></div>
        <div className="status-item"><span className="status-label">BDD to PW errors</span><div className="status-value">{pwFromBddErrors.length > 0 ? <ul className="simple-list">{pwFromBddErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No BDD to Playwright errors."}</div></div>
      </div> : null}

      {approveMissingStepsResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Step definition file</span><p className="status-value">{approveMissingStepsResult.filePath || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Appended snippets</span><div className="status-value">{appendedMissingStepSnippets.length > 0 ? <ul className="simple-list">{appendedMissingStepSnippets.map((snippet, index) => <li key={`${snippet}-${index}`}>Snippet {index + 1} appended.</li>)}</ul> : "No snippets appended."}</div></div>
        <div className="status-item"><span className="status-label">Skipped snippets</span><div className="status-value">{skippedMissingStepSnippets.length > 0 ? <ul className="simple-list">{skippedMissingStepSnippets.map((snippet, index) => <li key={`${snippet}-${index}`}>Snippet {index + 1} skipped.</li>)}</ul> : "No snippets skipped."}</div></div>
        <div className="status-item"><span className="status-label">Append errors</span><div className="status-value">{approveMissingStepsErrors.length > 0 ? <ul className="simple-list">{approveMissingStepsErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No append errors."}</div></div>
      </div> : null}

      {runPwResult ? <div className="status-list">
        <div className="status-item"><span className="status-label">Run target</span><p className="status-value">{runPwResult.fileName || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Run status</span><p className="status-value">{runPwResult.status}</p></div>
        <div className="status-item"><span className="status-label">Run command</span><p className="status-value">{runPwResult.command || "N/A"}</p></div>
        <div className="status-item"><span className="status-label">Exit code</span><p className="status-value">{runPwResult.exitCode}</p></div>
        <div className="status-item"><span className="status-label">Playwright stdout</span><div className="status-value"><textarea className="code-output" readOnly value={runPwResult.stdout} rows={12} spellCheck={false} /></div></div>
        <div className="status-item"><span className="status-label">Playwright stderr</span><div className="status-value"><textarea className="code-output" readOnly value={runPwResult.stderr} rows={8} spellCheck={false} /></div></div>
        {(runPwResult as RunResponse & { htmlReportUrl?: string })?.htmlReportUrl ? <div className="status-item"><span className="status-label">HTML report</span><div className="status-value"><a href={(runPwResult as RunResponse & { htmlReportUrl?: string }).htmlReportUrl} target="_blank" rel="noreferrer">Open latest HTML report</a></div></div> : null}
        <div className="status-item"><span className="status-label">Run errors</span><div className="status-value">{runPwErrors.length > 0 ? <ul className="simple-list">{runPwErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul> : "No run errors."}</div></div>
      </div> : null}
    </div>
  );
}
