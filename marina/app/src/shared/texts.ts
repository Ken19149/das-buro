// Helpers for the editable texts, shared by server, client and tests.

/** { a: { b: "x" } } → { "a.b": "x" } */
export function flattenTexts(
  tree: object,
  prefix = "",
  out: Record<string, string> = {},
): Record<string, string> {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else if (v && typeof v === "object") flattenTexts(v, key, out);
  }
  return out;
}

/** The {{fields}} a text needs, sorted, each once. */
export function placeholders(text: string): string[] {
  return [
    ...new Set([...text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1])),
  ].sort();
}

/**
 * A changed text must keep exactly the fields of the original: without them
 * dates, prices or login links would be missing.
 */
export function samePlaceholders(original: string, changed: string): boolean {
  return placeholders(original).join() === placeholders(changed).join();
}

/** Fill {{fields}}; unknown ones become empty. */
export function fillText(
  text: string,
  vars: Record<string, string | number> = {},
): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_m, k: string) =>
    String(vars[k] ?? ""),
  );
}
