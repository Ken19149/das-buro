// Texts the office has changed (language fixes), for every page and email.
import { HttpError, prisma } from "wasp/server";
import type {
  GetChangedTexts,
  GetEmailTexts,
  SaveText,
} from "wasp/server/operations";
import * as z from "zod";
import { da } from "../client/i18n/da";
import { en } from "../client/i18n/en";
import { loadSettings } from "../booking/queue";
import { audit } from "../server/audit";
import { requireAdmin } from "../server/auth";
import { refreshTexts } from "../server/texts";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { emailTexts } from "../shared/emailTexts";
import { flattenTexts, samePlaceholders } from "../shared/texts";

const defaults = {
  da: {
    ...flattenTexts(da),
    ...flattenTexts(emailTexts.da, "email"),
  } as Record<string, string>,
  en: {
    ...flattenTexts(en),
    ...flattenTexts(emailTexts.en, "email"),
  } as Record<string, string>,
};

type Texts = Record<"da" | "en", Record<string, string>>;

async function loadOverrides(email: boolean): Promise<Texts> {
  const rows = await prisma.textOverride.findMany();
  const out: Texts = { da: {}, en: {} };
  for (const r of rows)
    if (
      (r.lang === "da" || r.lang === "en") &&
      r.key.startsWith("email.") === email &&
      // A text that no longer exists in the app is ignored.
      r.key in defaults[r.lang]
    )
      out[r.lang][r.key] = r.value;
  return out;
}

/** Public: needed on every page, also before logging in. */
export const getChangedTexts: GetChangedTexts<
  void,
  { texts: Texts; englishEnabled: boolean }
> = async () => {
  const [texts, settings] = await Promise.all([
    loadOverrides(false),
    loadSettings(prisma),
  ]);
  return { texts, englishEnabled: settings.englishEnabled };
};

export const getEmailTexts: GetEmailTexts<void, Texts> = async (
  _args,
  context,
) => {
  requireAdmin(context.user);
  return loadOverrides(true);
};

const saveArgs = z.object({
  lang: z.enum(["da", "en"]),
  key: z.string().max(200),
  /** null = back to the original text. */
  value: z.string().trim().min(1).max(4000).nullable(),
});

export const saveText: SaveText<z.infer<typeof saveArgs>, void> = async (
  rawArgs,
  context,
) => {
  const admin = requireAdmin(context.user);
  const { lang, key, value } = ensureArgsSchemaOrThrowHttpError(
    saveArgs,
    rawArgs,
  );
  if (!Object.hasOwn(defaults[lang], key))
    throw new HttpError(404, "Text not found");
  const original = defaults[lang][key];
  if (value !== null && !samePlaceholders(original, value))
    throw new HttpError(400, "TEXT_FIELDS", { code: "TEXT_FIELDS" });

  await prisma.$transaction(async (tx) => {
    const where = { lang_key: { lang, key } };
    const before = await tx.textOverride.findUnique({ where });
    if (value === null || value === original) {
      if (before) await tx.textOverride.delete({ where });
    } else {
      await tx.textOverride.upsert({
        where,
        create: { lang, key, value },
        update: { value },
      });
    }
    await audit(tx, {
      actorId: admin.id,
      action: "text.update",
      entityType: "Settings",
      entityId: key,
      data: {
        [`${lang}: ${key}`]: {
          from: before?.value ?? original,
          to: value ?? original,
        },
      },
    });
  });
  await refreshTexts();
};
