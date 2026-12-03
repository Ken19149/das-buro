// Opening hours: the weekly schedule (admin) and changes to a single day
// (operators and admins).
import { HttpError, prisma } from "wasp/server";
import type {
  AdjustDay,
  GetWeekSchedule,
  SaveWeekSchedule,
} from "wasp/server/operations";
import * as z from "zod";
import { capacitySlots, nextOffset, scheduledBlock } from "../booking/engine";
import {
  ensureBlock,
  liveBookings,
  loadClosures,
  loadSettings,
  loadTemplates,
  lockBlock,
  tidyBlock,
} from "../booking/queue";
import { fromDateKey, todayKey } from "../booking/time";
import { audit } from "../server/audit";
import { requireAdmin, requireStaff } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";

const minutes = z
  .number()
  .int()
  .min(0)
  .max(24 * 60);
const periodSchema = z.enum(["MORNING", "AFTERNOON"]);

function scheduleError(code: string) {
  return new HttpError(409, code, { code });
}

// ---------------------------------------------------------------------------
// One day: operator adjusts hours, closes or opens a half-day
// ---------------------------------------------------------------------------

const adjustArgs = z
  .object({
    craneId: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    period: periodSchema,
    /** "hours": open with these hours. "close": closed. "reset": weekly schedule. */
    mode: z.enum(["hours", "close", "reset"]),
    startMinutes: minutes.optional(),
    endMinutes: minutes.optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine(
    (a) =>
      a.mode !== "hours" ||
      (a.startMinutes !== undefined &&
        a.endMinutes !== undefined &&
        a.endMinutes > a.startMinutes),
    "INVALID_HOURS",
  );

/**
 * Change one crane's half-day without touching the weekly schedule. Refuses
 * changes that would push out booked customers: closing a half-day with
 * bookings, shortening it below the booked queue, or moving the start after
 * exact times have been sent. (Admins cancel bookings first.)
 */
export const adjustDay: AdjustDay<z.infer<typeof adjustArgs>, void> = async (
  rawArgs,
  context,
) => {
  const staff = requireStaff(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(adjustArgs, rawArgs);
  const now = new Date();
  const settings = await loadSettings(prisma);
  if (args.date < todayKey(now, settings.timeZone))
    throw scheduleError("DAY_IN_PAST");
  const crane = await prisma.crane.findUnique({ where: { id: args.craneId } });
  if (!crane) throw new HttpError(404, "Crane not found");

  const day = fromDateKey(args.date);
  const [templates, closures] = await Promise.all([
    loadTemplates(prisma),
    loadClosures(prisma, day, day),
  ]);
  const planned = scheduledBlock(
    args.date,
    args.period,
    crane.id,
    templates,
    closures,
  );

  await prisma.$transaction(async (tx) => {
    const slotMinutes = planned?.slotMinutes ?? 30;
    const target =
      args.mode === "hours"
        ? {
            startMinutes: args.startMinutes!,
            endMinutes: args.endMinutes!,
            status: "OPEN" as const,
          }
        : args.mode === "reset" && planned
          ? {
              startMinutes: planned.startMinutes,
              endMinutes: planned.endMinutes,
              status: "OPEN" as const,
            }
          : null; // close, or reset to "no hours that day"

    const block = await ensureBlock(
      tx,
      { date: args.date, period: args.period, craneId: crane.id },
      {
        date: args.date,
        period: args.period,
        craneId: crane.id,
        startMinutes: target?.startMinutes ?? planned?.startMinutes ?? 480,
        endMinutes: target?.endMinutes ?? planned?.endMinutes ?? 720,
        slotMinutes,
      },
    );
    if (!block) throw new Error("Block could not be created");
    await lockBlock(tx, block.id);
    await tidyBlock(tx, block, now);
    const live = await liveBookings(tx, block.id, now);

    if (!target) {
      if (live.length > 0) throw scheduleError("DAY_HAS_BOOKINGS");
    } else {
      const capacity = capacitySlots({
        ...target,
        slotMinutes: block.slotMinutes,
      });
      if (capacity < nextOffset(live))
        throw scheduleError("TOO_SHORT_FOR_BOOKINGS");
      if (
        block.lockedAt &&
        live.length > 0 &&
        target.startMinutes !== block.startMinutes
      )
        throw scheduleError("TIMES_ALREADY_SENT");
    }

    await tx.block.update({
      where: { id: block.id },
      data: target
        ? { ...target, note: args.mode === "reset" ? null : args.note || null }
        : {
            status: "CLOSED",
            note: args.mode === "reset" ? null : args.note || null,
          },
    });
    await audit(tx, {
      actorId: staff.id,
      action: `schedule.day.${args.mode}`,
      entityType: "Block",
      entityId: block.id,
      data: {
        crane: crane.name,
        date: args.date,
        period: args.period,
        from: {
          start: block.startMinutes,
          end: block.endMinutes,
          status: block.status,
        },
        to: target ?? { status: "CLOSED" },
        note: args.note ?? null,
      },
    });
  });
};

// ---------------------------------------------------------------------------
// Weekly schedule (admin)
// ---------------------------------------------------------------------------

export type WeekEntry = {
  weekday: number; // 1 = Monday … 7 = Sunday
  period: "MORNING" | "AFTERNOON";
  startMinutes: number;
  endMinutes: number;
};

export type WeekSchedule = Array<{
  craneId: string;
  craneName: string;
  slotMinutes: number;
  entries: WeekEntry[];
  /** Entries limited to a date range (not edited on this page). */
  datedEntries: number;
}>;

export const getWeekSchedule: GetWeekSchedule<void, WeekSchedule> = async (
  _args,
  context,
) => {
  requireAdmin(context.user);
  const cranes = await prisma.crane.findMany({
    where: { archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      templates: { orderBy: [{ weekday: "asc" }, { period: "asc" }] },
    },
  });
  return cranes.map((c) => {
    const plain = c.templates.filter(
      (t) => t.isActive && !t.validFrom && !t.validUntil,
    );
    return {
      craneId: c.id,
      craneName: c.name,
      slotMinutes: plain[0]?.slotMinutes ?? 30,
      entries: plain.map((t) => ({
        weekday: t.weekday,
        period: t.period,
        startMinutes: t.startMinutes,
        endMinutes: t.endMinutes,
      })),
      datedEntries: c.templates.length - plain.length,
    };
  });
};

const weekArgs = z.object({
  craneId: z.string(),
  slotMinutes: z.number().int().min(5).max(240),
  entries: z
    .array(
      z
        .object({
          weekday: z.number().int().min(1).max(7),
          period: periodSchema,
          startMinutes: minutes,
          endMinutes: minutes,
        })
        .refine((e) => e.endMinutes > e.startMinutes, "INVALID_HOURS"),
    )
    .max(14),
});

/**
 * Replace a crane's weekly schedule. Days that already have bookings keep
 * their hours (blocks are snapshots); change those in the day view.
 */
export const saveWeekSchedule: SaveWeekSchedule<
  z.infer<typeof weekArgs>,
  void
> = async (rawArgs, context) => {
  const admin = requireAdmin(context.user);
  const args = ensureArgsSchemaOrThrowHttpError(weekArgs, rawArgs);
  const keys = args.entries.map((e) => `${e.weekday}-${e.period}`);
  if (new Set(keys).size !== keys.length)
    throw new HttpError(400, "Duplicate weekday/period");

  await prisma.$transaction(async (tx) => {
    const crane = await tx.crane.findUnique({ where: { id: args.craneId } });
    if (!crane) throw new HttpError(404, "Crane not found");
    await tx.scheduleTemplate.deleteMany({
      where: { craneId: crane.id, validFrom: null, validUntil: null },
    });
    await tx.scheduleTemplate.createMany({
      data: args.entries.map((e) => ({
        ...e,
        craneId: crane.id,
        slotMinutes: args.slotMinutes,
      })),
    });
    await audit(tx, {
      actorId: admin.id,
      action: "schedule.week.update",
      entityType: "Crane",
      entityId: crane.id,
      data: { slotMinutes: args.slotMinutes, entries: args.entries },
    });
  });
};
