/**
 * Turns fetched HTML into plain text and a few structured signals. The output is data
 * for agents, never instructions: callers wrap it as untrusted content.
 */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const value =
        code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000
        ? String.fromCodePoint(value)
        : "";
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

export interface ExtractedPage {
  title: string | null;
  description: string | null;
  text: string;
  emails: string[];
  phones: string[];
  /** Same-site links that usually hold contact or company details. */
  relevantLinks: string[];
}

const RELEVANT_LINK = /(contact|about|company|who-we-are|team|services|what-we-do)/i;

export function extractPage(html: string, pageUrl: string, maxTextChars = 20000): ExtractedPage {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const description =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1];

  const base = new URL(pageUrl);
  const links = new Set<string>();
  const mailtos = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    const href = decodeEntities(match[1].trim());
    if (href.toLowerCase().startsWith("mailto:")) {
      const address = href.slice(7).split("?")[0];
      if (address) mailtos.add(address.toLowerCase());
      continue;
    }
    try {
      const target = new URL(href, base);
      if (
        (target.protocol === "https:" || target.protocol === "http:") &&
        target.hostname.replace(/^www\./, "") === base.hostname.replace(/^www\./, "") &&
        RELEVANT_LINK.test(target.pathname)
      ) {
        target.hash = "";
        links.add(target.toString());
      }
    } catch {
      // ignore malformed links
    }
  }

  const text = decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article|header|footer)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxTextChars);

  const emails = new Set(mailtos);
  for (const match of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) {
    const email = match[0].toLowerCase();
    if (!/\.(png|jpe?g|gif|svg|webp)$/.test(email)) emails.add(email);
  }
  const phones = new Set<string>();
  for (const match of text.matchAll(/(?:\+?263|\b0)[\s-]?(?:\d[\s-]?){8,10}\b/g)) {
    phones.add(match[0].replace(/[\s-]/g, ""));
  }

  return {
    title: title ? decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 300) : null,
    description: description ? decodeEntities(description).trim().slice(0, 500) : null,
    text,
    emails: [...emails].slice(0, 20),
    phones: [...phones].slice(0, 10),
    relevantLinks: [...links].slice(0, 10),
  };
}
