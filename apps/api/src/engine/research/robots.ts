/**
 * Minimal robots.txt evaluation (RFC 9309): the most specific matching user-agent group
 * applies; within it the longest matching rule wins, and Allow wins a tie. Supports
 * "*" wildcards and "$" end anchors. Crawl-delay is honoured when present.
 */

export const USER_AGENT_TOKEN = "camlukresearchbot";

interface Rule {
  allow: boolean;
  pattern: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
  crawlDelaySeconds: number | null;
}

export interface RobotsPolicy {
  isAllowed(path: string): boolean;
  crawlDelayMs: number | null;
}

function parseGroups(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelaySeconds: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      if (value === "" && field === "disallow") continue; // "Disallow:" allows everything
      current.rules.push({ allow: field === "allow", pattern: value });
    } else if (field === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelaySeconds = seconds;
    }
  }
  return groups;
}

function patternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function parseRobots(text: string | null, userAgent = USER_AGENT_TOKEN): RobotsPolicy {
  const groups = parseGroups(text ?? "");
  const agent = userAgent.toLowerCase();
  const specific = groups.filter((group) =>
    group.agents.some((a) => a !== "*" && agent.includes(a)),
  );
  const selected = specific.length
    ? specific
    : groups.filter((group) => group.agents.includes("*"));
  const rules = selected.flatMap((group) => group.rules);
  const delays = selected
    .map((group) => group.crawlDelaySeconds)
    .filter((delay): delay is number => delay !== null);

  return {
    crawlDelayMs: delays.length ? Math.min(Math.max(...delays), 60) * 1000 : null,
    isAllowed(path: string) {
      let best: Rule | null = null;
      for (const rule of rules) {
        if (!patternToRegExp(rule.pattern).test(path)) continue;
        if (
          !best ||
          rule.pattern.length > best.pattern.length ||
          (rule.pattern.length === best.pattern.length && rule.allow)
        ) {
          best = rule;
        }
      }
      return best ? best.allow : true;
    },
  };
}

/** robots.txt fetch outcome → policy, per RFC 9309 §2.3.1. */
export function policyForRobotsResponse(status: number | null, body: string | null): RobotsPolicy {
  if (status !== null && status >= 200 && status < 300) return parseRobots(body);
  if (status !== null && status >= 400 && status < 500) return parseRobots(""); // no robots.txt: allowed
  // Unreachable or server error: assume complete disallow until it can be fetched.
  return parseRobots("User-agent: *\nDisallow: /");
}
