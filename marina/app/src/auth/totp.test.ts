import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  codeForStep,
  stepAt,
  verifyTotp,
} from "./totp";

// RFC 6238 appendix B: ASCII "12345678901234567890" as the SHA-1 key.
const secret = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("round-trips base32", () => {
    const buf = Buffer.from("hello marina");
    expect(base32Decode(base32Encode(buf)).toString()).toBe("hello marina");
  });

  it("matches the RFC 6238 test vectors (8 digits)", () => {
    expect(codeForStep(secret, stepAt(59_000), 8)).toBe("94287082");
    expect(codeForStep(secret, stepAt(1111111109_000), 8)).toBe("07081804");
    expect(codeForStep(secret, stepAt(2000000000_000), 8)).toBe("69279037");
  });

  it("accepts the current and neighbouring codes, once", () => {
    const now = new Date(1_800_000_000_000);
    const step = stepAt(now);
    expect(verifyTotp(secret, codeForStep(secret, step), now)).toBe(step);
    expect(verifyTotp(secret, codeForStep(secret, step - 1), now)).toBe(
      step - 1,
    );
    expect(verifyTotp(secret, codeForStep(secret, step - 3), now)).toBeNull();
    // already used
    expect(verifyTotp(secret, codeForStep(secret, step), now, step)).toBeNull();
    expect(verifyTotp(secret, "12345", now)).toBeNull();
  });
});
