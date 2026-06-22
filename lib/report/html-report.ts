import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

type HtmlReportInput = {
  title: string;
  fileName: string;
  status: "passed" | "failed";
  command: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  errors: string[];
  playwrightHtmlReportPath: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function statusLabel(status: "passed" | "failed") {
  return status === "passed" ? "Passed" : "Failed";
}

function formatDuration(durationMs: number) {
  if (!Number.isFinite(durationMs) || durationMs < 1000) {
    return `${durationMs} ms`;
  }

  const seconds = (durationMs / 1000).toFixed(1);
  return `${seconds} s`;
}

export async function writeReadableHtmlReport(input: HtmlReportInput) {
  const reportDir = path.join(process.cwd(), "public", "reports", "latest");
  const reportPath = path.join(reportDir, "index.html");
  const reportUrl = "/reports/latest/index.html";

  await mkdir(reportDir, { recursive: true });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(input.title)}</title>
  <style>
    :root{
      --bg:#0b1020;
      --panel:#121933;
      --panel-2:#182244;
      --text:#eef2ff;
      --muted:#b6c2e1;
      --line:#2b3a68;
      --accent:#65d6ff;
      --good:#1cc88a;
      --bad:#ff6b6b;
      --warning:#ffcf66;
      --shadow:0 18px 60px rgba(0,0,0,.28);
      --radius:18px;
      --radius-sm:12px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      --sans: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    *{box-sizing:border-box}
    body{
      margin:0;
      font-family:var(--sans);
      background:
        radial-gradient(circle at top right, rgba(101,214,255,.18), transparent 30%),
        linear-gradient(180deg, #0a0f1f 0%, #0f1630 100%);
      color:var(--text);
      line-height:1.55;
    }
    .shell{
      max-width:1280px;
      margin:0 auto;
      padding:32px 20px 48px;
    }
    .hero{
      display:flex;
      gap:16px;
      align-items:flex-start;
      justify-content:space-between;
      flex-wrap:wrap;
      margin-bottom:24px;
    }
    .hero h1{
      margin:0 0 8px;
      font-size:clamp(28px, 4vw, 42px);
      line-height:1.1;
    }
    .hero p{
      margin:0;
      color:var(--muted);
      max-width:72ch;
    }
    .badge{
      padding:10px 14px;
      border-radius:999px;
      font-weight:700;
      font-size:14px;
      letter-spacing:.02em;
      border:1px solid var(--line);
      background:rgba(255,255,255,.04);
    }
    .badge.pass{
      color:#062818;
      background:var(--good);
      border-color:transparent;
    }
    .badge.fail{
      color:#3b0505;
      background:var(--bad);
      border-color:transparent;
    }
    .grid{
      display:grid;
      grid-template-columns:repeat(12, 1fr);
      gap:18px;
    }
    .card{
      grid-column:span 12;
      background:linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.03));
      border:1px solid var(--line);
      border-radius:var(--radius);
      box-shadow:var(--shadow);
      overflow:hidden;
    }
    .card-inner{
      padding:20px;
    }
    .span-4{grid-column:span 4}
    .span-6{grid-column:span 6}
    .span-8{grid-column:span 8}
    .span-12{grid-column:span 12}
    .kicker{
      color:var(--accent);
      font-weight:700;
      font-size:12px;
      letter-spacing:.12em;
      text-transform:uppercase;
      margin-bottom:12px;
    }
    .metric{
      font-size:30px;
      font-weight:800;
      margin:0 0 6px;
    }
    .label{
      color:var(--muted);
      font-size:14px;
      margin:0;
    }
    .meta{
      display:grid;
      grid-template-columns:220px 1fr;
      gap:12px 18px;
      align-items:start;
    }
    .meta dt{
      color:var(--muted);
      font-weight:600;
    }
    .meta dd{
      margin:0;
      word-break:break-word;
    }
    .code{
      background:#0a1124;
      border:1px solid var(--line);
      border-radius:var(--radius-sm);
      padding:16px;
      color:#dff5ff;
      font-family:var(--mono);
      font-size:13px;
      white-space:pre-wrap;
      overflow:auto;
      max-height:520px;
    }
    .error-list{
      margin:0;
      padding-left:18px;
    }
    .error-list li{
      margin:0 0 8px;
      color:#ffd0d0;
    }
    a.report-link{
      color:#9addff;
      text-decoration:none;
      font-weight:700;
    }
    a.report-link:hover{
      text-decoration:underline;
    }
    @media (max-width: 900px){
      .span-4,.span-6,.span-8,.span-12{grid-column:span 12}
      .meta{grid-template-columns:1fr}
    }
  </style>
</head>
<body>
  <main class="shell">
    <section class="hero">
      <div>
        <h1>${escapeHtml(input.title)}</h1>
        <p>Readable execution summary for the most recent generated Playwright run.</p>
      </div>
      <div class="badge ${input.status === "passed" ? "pass" : "fail"}">${statusLabel(
        input.status
      )}</div>
    </section>

    <section class="grid">
      <article class="card span-4">
        <div class="card-inner">
          <div class="kicker">Status</div>
          <p class="metric">${statusLabel(input.status)}</p>
          <p class="label">Overall execution state</p>
        </div>
      </article>

      <article class="card span-4">
        <div class="card-inner">
          <div class="kicker">Duration</div>
          <p class="metric">${escapeHtml(formatDuration(input.durationMs))}</p>
          <p class="label">Measured from process start to completion</p>
        </div>
      </article>

      <article class="card span-4">
        <div class="card-inner">
          <div class="kicker">Exit code</div>
          <p class="metric">${escapeHtml(String(input.exitCode))}</p>
          <p class="label">Returned by Playwright</p>
        </div>
      </article>

      <article class="card span-12">
        <div class="card-inner">
          <div class="kicker">Run details</div>
          <dl class="meta">
            <dt>Feature file</dt>
            <dd>${escapeHtml(input.fileName)}</dd>

            <dt>Command</dt>
            <dd>${escapeHtml(input.command)}</dd>

            <dt>Playwright HTML report path</dt>
            <dd>${escapeHtml(input.playwrightHtmlReportPath || "N/A")}</dd>
          </dl>
        </div>
      </article>

      <article class="card span-12">
        <div class="card-inner">
          <div class="kicker">Errors</div>
          ${
            input.errors.length > 0
              ? `<ul class="error-list">${input.errors
                  .map((error) => `<li>${escapeHtml(error)}</li>`)
                  .join("")}</ul>`
              : `<p class="label">No API-level errors were returned.</p>`
          }
        </div>
      </article>

      <article class="card span-6">
        <div class="card-inner">
          <div class="kicker">Stdout</div>
          <div class="code">${escapeHtml(input.stdout || "No stdout captured.")}</div>
        </div>
      </article>

      <article class="card span-6">
        <div class="card-inner">
          <div class="kicker">Stderr</div>
          <div class="code">${escapeHtml(input.stderr || "No stderr captured.")}</div>
        </div>
      </article>
    </section>
  </main>
</body>
</html>`;

  await writeFile(reportPath, html, "utf8");

  return {
    htmlReportPath: reportPath,
    htmlReportUrl: reportUrl,
  };
}
