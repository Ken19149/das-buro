// Prices and booking rules: edited by admins, shown to everyone on /prices.
import { HttpError, prisma } from "wasp/server";
import type {
  GetPriceInfo,
  GetPricing,
  SavePricing,
} from "wasp/server/operations";
import * as z from "zod";
import { loadSettings } from "../booking/queue";
import { audit } from "../server/audit";
import { requireAdmin } from "../server/auth";
import { refreshTexts } from "../server/texts";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

export type SeasonRow = {
  id?: string;
  name: string;
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
};

export type PricingData = {
  residentExtraLiftOre: number;
  freeLiftsPerYear: number;
  freeLiftsInOffSeason: boolean;
  noShowFeeOre: number;
  changeDeadlineHours: number;
  bookingHorizonDays: number;
  oneBookingPerBoat: boolean;
  englishEnabled: boolean;
  loginHistoryDays: number;
  refundPolicy: "NONE" | "FULL_BEFORE_DEADLINE";
  membershipFeeCheck: boolean;
  membershipFeeDueMonth: number;
  membershipFeeDueDay: number;
  contactPhone: string | null;
  contactEmail: string | null;
  contactAddress: string | null;
  priceInfoDa: string | null;
  priceInfoEn: string | null;
  seasons: SeasonRow[];
  cranes: Array<{ id: string; name: string; nonResidentPriceOre: number }>;
};

async function loadPricingData(): Promise<PricingData> {
  const [s, seasons, cranes] = await Promise.all([
    loadSettings(prisma),
    prisma.season.findMany({
      orderBy: [{ startMonth: "asc" }, { startDay: "asc" }],
    }),
    prisma.crane.findMany({
      where: { archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  return {
    residentExtraLiftOre: s.residentExtraLiftOre,
    freeLiftsPerYear: s.freeLiftsPerYear,
    freeLiftsInOffSeason: s.freeLiftsInOffSeason,
    noShowFeeOre: s.noShowFeeOre,
    changeDeadlineHours: s.changeDeadlineHours,
    bookingHorizonDays: s.bookingHorizonDays,
    oneBookingPerBoat: s.oneBookingPerBoat,
    englishEnabled: s.englishEnabled,
    loginHistoryDays: s.loginHistoryDays,
    refundPolicy: s.refundPolicy,
    membershipFeeCheck: s.membershipFeeCheck,
    membershipFeeDueMonth: s.membershipFeeDueMonth,
    membershipFeeDueDay: s.membershipFeeDueDay,
    contactPhone: s.contactPhone,
    contactEmail: s.contactEmail,
    contactAddress: s.contactAddress,
    priceInfoDa: s.priceInfoDa,
    priceInfoEn: s.priceInfoEn,
    seasons: seasons.map(
      ({ id, name, startMonth, startDay, endMonth, endDay }) => ({
        id,
        name,
        startMonth,
        startDay,
        endMonth,
        endDay,
      }),
    ),
    cranes: cranes.map((c) => ({
      id: c.id,
      name: c.name,
      nonResidentPriceOre: c.nonResidentPriceOre,
    })),
  };
}

export const getPricing: GetPricing<void, PricingData> = async (
  _args,
  context,
) => {
  requireAdmin(context.user);
  return loadPricingData();
};

// Days per month in a leap year, so 29 February is allowed.
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const validDay = (m: number, d: number) => d >= 1 && d <= DAYS_IN_MONTH[m - 1];

const ore = z.number().int().min(0).max(10_000_000);
const pricingArgs = z
  .object({
    residentExtraLiftOre: ore,
    freeLiftsPerYear: z.number().int().min(0).max(20),
    freeLiftsInOffSeason: z.boolean(),
    noShowFeeOre: ore,
    changeDeadlineHours: z
      .number()
      .int()
      .min(0)
      .max(24 * 14),
    bookingHorizonDays: z.number().int().min(7).max(400),
    oneBookingPerBoat: z.boolean(),
    englishEnabled: z.boolean(),
    loginHistoryDays: z.number().int().min(7).max(3650),
    refundPolicy: z.enum(["NONE", "FULL_BEFORE_DEADLINE"]),
    membershipFeeCheck: z.boolean(),
    membershipFeeDueMonth: z.number().int().min(1).max(12),
    membershipFeeDueDay: z.number().int().min(1).max(31),
    contactPhone: z.string().trim().max(40).nullable(),
    contactEmail: z.string().trim().max(120).nullable(),
    contactAddress: z.string().trim().max(200).nullable(),
    priceInfoDa: z.string().trim().max(5000).nullable(),
    priceInfoEn: z.string().trim().max(5000).nullable(),
    seasons: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(60),
            startMonth: z.number().int().min(1).max(12),
            startDay: z.number().int().min(1).max(31),
            endMonth: z.number().int().min(1).max(12),
            endDay: z.number().int().min(1).max(31),
          })
          .refine(
            (s) =>
              validDay(s.startMonth, s.startDay) &&
              validDay(s.endMonth, s.endDay),
            "INVALID_DATE",
          ),
      )
      .max(12),
    cranes: z.array(z.object({ id: z.string(), nonResidentPriceOre: ore })),
  })
  .refine(
    (a) => validDay(a.membershipFeeDueMonth, a.membershipFeeDueDay),
    "INVALID_DATE",
  );

/**
 * Save prices and rules. Already-made bookings keep the price they were
 * booked at; new prices apply to new bookings.
 */
export const savePricing: SavePricing<
  z.infer<typeof pricingArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const { seasons, cranes, ...settings } = ensureArgsSchemaOrThrowHttpError(
    pricingArgs,
    rawArgs,
  );
  const before = await loadPricingData();

  await prisma.$transaction(async (tx) => {
    await tx.settings.update({
      where: { id: 1 },
      data: {
        ...settings,
        contactPhone: settings.contactPhone || null,
        contactEmail: settings.contactEmail || null,
        contactAddress: settings.contactAddress || null,
        priceInfoDa: settings.priceInfoDa || null,
        priceInfoEn: settings.priceInfoEn || null,
      },
    });
    await tx.season.deleteMany({});
    await tx.season.createMany({ data: seasons });
    for (const c of cranes) {
      const updated = await tx.crane.updateMany({
        where: { id: c.id },
        data: { nonResidentPriceOre: c.nonResidentPriceOre },
      });
      if (updated.count === 0) throw new HttpError(404, "Crane not found");
    }

    // Log only what changed, as before → after.
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, value] of Object.entries(settings)) {
      const old = before[key as keyof typeof settings] ?? null;
      const now = value === "" ? null : value;
      if (old !== now) changes[key] = { from: old, to: now };
    }
    const seasonText = (list: SeasonRow[]) =>
      list
        .map(
          (s) =>
            `${s.name} ${s.startDay}/${s.startMonth}–${s.endDay}/${s.endMonth}`,
        )
        .join(", ");
    if (seasonText(before.seasons) !== seasonText(seasons))
      changes.seasons = {
        from: seasonText(before.seasons),
        to: seasonText(seasons),
      };
    for (const c of cranes) {
      const old = before.cranes.find((x) => x.id === c.id);
      if (old && old.nonResidentPriceOre !== c.nonResidentPriceOre)
        changes[`price ${old.name}`] = {
          from: old.nonResidentPriceOre,
          to: c.nonResidentPriceOre,
        };
    }
    await audit(tx, {
      actorId: admin.id,
      action: "pricing.update",
      entityType: "Settings",
      entityId: "1",
      data: JSON.parse(JSON.stringify(changes)),
    });
  });
  // Emails follow the language setting.
  await refreshTexts();
};

// ---------------------------------------------------------------------------
// Public: /prices page and the booking page's price note
// ---------------------------------------------------------------------------

export type PriceInfo = Omit<PricingData, "cranes" | "contactEmail"> & {
  cranes: Array<{
    name: string;
    maxBoatWeightKg: number;
    maxBoatWidthCm: number | null;
    nonResidentPriceOre: number;
  }>;
  contactEmail: string | null;
  /** Weight choices for the boat form (see shared/cranes weightOptions). */
  weightOptionsKg: number[];
};

export const getPriceInfo: GetPriceInfo<void, PriceInfo> = async () => {
  const [data, settings] = await Promise.all([
    loadPricingData(),
    loadSettings(prisma),
  ]);
  const cranes = await prisma.crane.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return {
    ...data,
    weightOptionsKg: settings.weightOptionsKg,
    seasons: data.seasons.map(({ id: _id, ...s }) => s),
    cranes: cranes.map((c) => ({
      name: c.name,
      maxBoatWeightKg: c.maxBoatWeightKg,
      maxBoatWidthCm: c.maxBoatWidthCm,
      nonResidentPriceOre: c.nonResidentPriceOre,
    })),
  };
};
