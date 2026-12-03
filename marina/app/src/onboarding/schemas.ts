// Validation shared by client and server. Error messages are translation keys
// (see src/client/i18n/en.ts), so the browser can show them in Danish/English.
import * as z from "zod";

export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => {
    const digits = v.replace(/[\s\-()]/g, "").replace(/^\+/, "");
    return /^\d{8,15}$/.test(digits);
  }, "validation.phoneInvalid");

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "validation.fullNameRequired").max(120),
  phone: phoneSchema,
});

export const boatInputSchema = z.object({
  name: z.string().trim().min(1, "boatForm.errors.nameRequired").max(80),
  /** Make and model, e.g. "Bavaria 34". */
  model: z.string().trim().min(1, "boatForm.errors.modelRequired").max(80),
  type: z.enum(["SAILBOAT", "MOTORBOAT", "OTHER"]),
  lengthCm: z
    .number("boatForm.errors.lengthInvalid")
    .int()
    .min(100, "boatForm.errors.lengthInvalid")
    .max(3000, "boatForm.errors.lengthInvalid"),
  widthCm: z
    .number("boatForm.errors.widthInvalid")
    .int()
    .min(50, "boatForm.errors.widthInvalid")
    .max(1000, "boatForm.errors.widthInvalid"),
  weightKg: z
    .number("boatForm.errors.weightRequired")
    .int()
    .min(50, "boatForm.errors.weightRequired")
    .max(100_000, "boatForm.errors.weightRequired"),
  weightIsEstimate: z.boolean(),
  registrationNumber: z.string().trim().max(40).optional(),
  /** Free text when type is OTHER, e.g. "Katamaran". */
  typeOther: z.string().trim().max(60).optional(),
  cradle: z.enum(["STANDARD", "PRIVATE"], "boatForm.errors.cradleRequired"),
  /** "Landplads" number, asked for boats on their own cradle. */
  landPlotNumber: z.string().trim().max(20).optional(),
});

export const claimSchema = z.object({
  memberNumber: z
    .string()
    .trim()
    .min(1, "validation.memberNumberRequired")
    .max(20),
  message: z.string().trim().max(500).optional(),
});

export type ProfileInput = z.infer<typeof profileSchema>;
export type BoatInput = z.infer<typeof boatInputSchema>;
export type ClaimInput = z.infer<typeof claimSchema>;

/** Field → first error message key, for showing next to inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    out[key] ??= issue.message;
  }
  return out;
}

/** Remove one field's error (call when the user edits that field). */
export function withoutError(
  errors: Record<string, string>,
  field: string,
): Record<string, string> {
  if (!(field in errors)) return errors;
  const { [field]: _removed, ...rest } = errors;
  return rest;
}

/** "8,5" or "8.5" metres → 850 cm. NaN if not a number. */
export function parseMetresToCm(input: string): number {
  const n = Number(input.trim().replace(",", "."));
  return input.trim() === "" || Number.isNaN(n) ? NaN : Math.round(n * 100);
}
