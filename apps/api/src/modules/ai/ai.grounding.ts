/** Flattens a snapshot result into citeable scalar facts. Everything here comes from the engine, not the AI. */

export interface Fact {
  key: string;
  value: string;
}

const MAX_FACTS = 300;
const LONG_ARRAY = 24;

export function flattenFacts(root: unknown): Fact[] {
  const facts: Fact[] = [];
  const walk = (node: unknown, path: string): void => {
    if (facts.length >= MAX_FACTS) return;
    if (node === null || node === undefined) return;
    if (typeof node === 'number' && Number.isFinite(node)) facts.push({ key: path, value: String(node) });
    else if (typeof node === 'string') {
      if (node.length <= 40) facts.push({ key: path, value: node });
    } else if (typeof node === 'boolean') facts.push({ key: path, value: String(node) });
    else if (Array.isArray(node)) {
      const idx =
        node.length > LONG_ARRAY
          ? [0, 1, 2, node.length - 3, node.length - 2, node.length - 1]
          : node.map((_, i) => i);
      for (const i of idx) walk(node[i], `${path}[${i}]`);
    } else if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>))
        walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(root, '');
  return facts;
}

const NUMBER = /-?\d[\d,]*(?:\.\d+)?/g;

/** "1,200.50" → "1200.5" so "1200.50", "1,200.5" and 1200.5 all compare equal. */
export function normalizeNumber(raw: string): string | null {
  const s = raw.replaceAll(',', '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  let [int = '0', frac = ''] = s.split('.');
  frac = frac.replace(/0+$/, '');
  int = int.replace(/^(-?)0+(?=\d)/, '$1');
  return frac ? `${int}.${frac}` : int;
}

export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((m) => normalizeNumber(m)).filter((n): n is string => n !== null);
}

/** The values a claim may quote: each fact exactly, or rounded to a whole number. */
function allowedValues(facts: Fact[]): Set<string> {
  const out = new Set<string>();
  for (const f of facts) {
    const n = normalizeNumber(f.value);
    if (n === null) continue;
    out.add(n);
    const num = Number(n);
    if (Number.isFinite(num)) out.add(String(Math.round(num)));
  }
  return out;
}

export interface GroundedExplanation {
  summary: string;
  claims: Array<{ text: string; evidence: string[] }>;
  droppedClaims: number;
}

/**
 * A claim survives only if every cited key exists, and every number it states appears in the facts it cites.
 * The summary may only use numbers found among the cited facts of surviving claims. Returns null when nothing is left.
 */
export function groundExplanation(
  out: { summary: string; claims: Array<{ text: string; evidence: string[] }> },
  facts: Fact[],
): GroundedExplanation | null {
  const byKey = new Map(facts.map((f) => [f.key, f] as const));
  const kept: Array<{ text: string; evidence: string[] }> = [];
  let dropped = 0;
  for (const c of out.claims) {
    const cited = c.evidence.map((k) => byKey.get(k));
    if (cited.some((f) => f === undefined)) {
      dropped++;
      continue;
    }
    const allowed = allowedValues(cited as Fact[]);
    if (!numbersIn(c.text).every((n) => allowed.has(n))) {
      dropped++;
      continue;
    }
    kept.push({ text: c.text, evidence: [...new Set(c.evidence)] });
  }
  if (kept.length === 0) return null;
  const allowedForSummary = allowedValues(kept.flatMap((c) => c.evidence.map((k) => byKey.get(k)!)));
  if (!numbersIn(out.summary).every((n) => allowedForSummary.has(n))) return null;
  return { summary: out.summary, claims: kept, droppedClaims: dropped };
}
