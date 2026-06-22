type NormalizeVisitedPagesResult = {
  visitedPages: string[];
  removedUrls: string[];
};

const TRACKING_PARAM_PREFIXES = [
  "utm_",
  "gclid",
  "dclid",
  "fbclid",
  "msclkid"
];

function isBlockedOrInvalidUrl(url: URL) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  if (host.includes("google.com") && path.startsWith("/sorry/index")) {
    return true;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return true;
  }

  return false;
}

function shouldDropQueryParam(paramName: string) {
  const lower = paramName.toLowerCase();
  return TRACKING_PARAM_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(prefix)
  );
}

function normalizeUrl(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (isBlockedOrInvalidUrl(parsed)) {
    return null;
  }

  parsed.hash = "";

  const keptParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!shouldDropQueryParam(key)) {
      keptParams.append(key, value);
    }
  }

  const sortedEntries = Array.from(keptParams.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );

  const finalParams = new URLSearchParams();
  for (const [key, value] of sortedEntries) {
    finalParams.append(key, value);
  }

  parsed.search = finalParams.toString() ? `?${finalParams.toString()}` : "";

  if (parsed.pathname !== "/") {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  }

  parsed.hostname = parsed.hostname.toLowerCase();

  return parsed.toString();
}

export function normalizeVisitedPages(input: string[]): NormalizeVisitedPagesResult {
  const unique = new Set<string>();
  const visitedPages: string[] = [];
  const removedUrls: string[] = [];

  for (const raw of input) {
    const normalized = normalizeUrl(raw);

    if (!normalized) {
      if (raw.trim()) {
        removedUrls.push(raw);
      }
      continue;
    }

    if (unique.has(normalized)) {
      removedUrls.push(raw);
      continue;
    }

    unique.add(normalized);
    visitedPages.push(normalized);
  }

  return {
    visitedPages,
    removedUrls
  };
}