import type { Page } from "@playwright/test";

export type DiscoveredLink = {
  text: string;
  href: string;
  sameOrigin: boolean;
};

export type DiscoveredButton = {
  text: string;
  type: string;
};

export type DiscoveredForm = {
  action: string;
  method: string;
  inputCount: number;
};

export type DomSummary = {
  pageTitle: string;
  finalUrl: string;
  links: DiscoveredLink[];
  buttons: DiscoveredButton[];
  forms: DiscoveredForm[];
  ctaCandidates: string[];
};

export async function extractDomSummary(
  page: Page,
  targetUrl: string
): Promise<DomSummary> {
  return page.evaluate(({ targetUrl }) => {
    const origin = new URL(targetUrl).origin;

    const normalizeText = (value: string | null | undefined) =>
      (value ?? "").replace(/\s+/g, " ").trim();

    const uniqueBy = <T,>(items: T[], getKey: (item: T) => string) => {
      const seen = new Set<string>();
      const result: T[] = [];

      for (const item of items) {
        const key = getKey(item);

        if (!key || seen.has(key)) {
          continue;
        }

        seen.add(key);
        result.push(item);
      }

      return result;
    };

    const linkItems = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("a[href]")
    )
      .map((anchor) => {
        const href = anchor.getAttribute("href") ?? "";
        const text = normalizeText(anchor.textContent);

        try {
          const absoluteHref = new URL(href, window.location.href).href;

          return {
            text: text || absoluteHref,
            href: absoluteHref,
            sameOrigin: new URL(absoluteHref).origin === origin
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is DiscoveredLink => Boolean(item));

    const buttonItems = Array.from(
      document.querySelectorAll<
        HTMLButtonElement | HTMLInputElement | HTMLElement
      >('button, [role="button"], input[type="button"], input[type="submit"]')
    )
      .map((element) => {
        const isInput = element instanceof HTMLInputElement;
        const text = normalizeText(
          isInput ? element.value : element.textContent
        );

        return {
          text: text || "Unnamed action",
          type: isInput ? element.type || "input" : element.tagName.toLowerCase()
        };
      })
      .filter((item) => item.text.length > 0);

    const formItems = Array.from(document.querySelectorAll<HTMLFormElement>("form")).map(
      (form) => ({
        action: form.action || window.location.href,
        method: (form.method || "get").toLowerCase(),
        inputCount: form.querySelectorAll("input, textarea, select").length
      })
    );

    const ctaPattern =
      /\b(sign up|sign in|login|log in|get started|start|try|book|buy|shop|contact|demo|pricing|subscribe|learn more)\b/i;

    const ctaCandidates = uniqueBy(
      [
        ...linkItems.map((item) => item.text),
        ...buttonItems.map((item) => item.text)
      ].filter((text) => ctaPattern.test(text)),
      (value) => value.toLowerCase()
    ).slice(0, 20);

    return {
      pageTitle: document.title || "Untitled page",
      finalUrl: window.location.href,
      links: uniqueBy(linkItems, (item) => item.href).slice(0, 200),
      buttons: uniqueBy(
        buttonItems,
        (item) => `${item.type}:${item.text.toLowerCase()}`
      ).slice(0, 100),
      forms: uniqueBy(
        formItems,
        (item) => `${item.action}:${item.method}:${item.inputCount}`
      ).slice(0, 50),
      ctaCandidates
    };
  }, { targetUrl });
}