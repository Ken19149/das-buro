import { describe, expect, it } from "vitest";
import { da } from "../client/i18n/da";
import { en } from "../client/i18n/en";
import { emailTexts } from "./emailTexts";
import {
  fillText,
  flattenTexts,
  placeholders,
  samePlaceholders,
} from "./texts";

describe("editable texts", () => {
  it("flattens and fills", () => {
    expect(flattenTexts({ a: { b: "x" }, c: "y" })).toEqual({
      "a.b": "x",
      c: "y",
    });
    expect(fillText("Hej {{name}}, {{ n }}", { name: "Bo", n: 2 })).toBe(
      "Hej Bo, 2",
    );
  });

  it("requires the same fields in a changed text", () => {
    expect(samePlaceholders("{{a}} og {{b}}", "{{b}}, {{a}}!")).toBe(true);
    expect(samePlaceholders("{{a}} og {{b}}", "{{a}}")).toBe(false);
    expect(samePlaceholders("tekst", "tekst {{x}}")).toBe(false);
    expect(placeholders("{{x}} {{ x }}")).toEqual(["x"]);
  });

  it("has the same fields in Danish and English", () => {
    for (const [a, b] of [
      [da, en],
      [emailTexts.da, emailTexts.en],
    ]) {
      const fa = flattenTexts(a);
      const fb = flattenTexts(b);
      expect(Object.keys(fa).sort()).toEqual(Object.keys(fb).sort());
      for (const k of Object.keys(fa))
        expect([k, placeholders(fa[k])]).toEqual([k, placeholders(fb[k])]);
    }
  });
});
