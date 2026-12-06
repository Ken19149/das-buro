// System → Backup: the backups on the server, made by the backup service
// (deploy/production/backup). Restoring replaces every piece of data, so it
// needs a system administrator who has confirmed with the app, and the service
// always makes a backup of the current data first.
import type { Request, Response } from "express";
import { env, HttpError, prisma } from "wasp/server";
import type { DownloadBackup, UploadBackup } from "wasp/server/api";
import type {
  GetBackups,
  MakeBackup,
  RestoreBackup,
} from "wasp/server/operations";
import type { AuthUser } from "wasp/auth";
import * as z from "zod";
import { requirePermission } from "../server/auth";
import { ensureArgsSchemaOrThrowHttpError } from "../server/validation";
import { forgetUnlocks, notifyOwners, requireConfirmed } from "./guard";

const fail = (status: number, code: string, extra?: object) =>
  new HttpError(status, code, { code, ...extra });

const NAME = /^marina-[A-Za-z0-9_.-]+\.dump$/;

async function service(path: string, init?: RequestInit & { duplex?: "half" }) {
  if (!env.BACKUP_TOKEN) throw fail(503, "BACKUP_UNAVAILABLE");
  try {
    return await fetch(`${env.BACKUP_URL}${path}`, {
      ...init,
      headers: {
        ...init?.headers,
        Authorization: `Bearer ${env.BACKUP_TOKEN}`,
      },
    });
  } catch {
    throw fail(503, "BACKUP_UNAVAILABLE");
  }
}

async function json<T>(res: Response | globalThis.Response): Promise<T> {
  return (await (res as globalThis.Response).json().catch(() => ({}))) as T;
}

export type BackupList = {
  available: boolean;
  backups: { name: string; size: number; time: number }[];
  busy: boolean;
  offsite: boolean;
  offsiteOk: number | null;
  keepDays: number;
};

export const getBackups: GetBackups<void, BackupList> = async (
  _args,
  context,
) => {
  requirePermission(context.user, "system.backup");
  const empty = {
    available: false,
    backups: [],
    busy: false,
    offsite: false,
    offsiteOk: null,
    keepDays: 30,
  };
  if (!env.BACKUP_TOKEN) return empty;
  try {
    const res = await service("/status");
    if (!res.ok) return empty;
    return {
      available: true,
      ...(await json<Omit<BackupList, "available">>(res)),
    };
  } catch {
    return empty;
  }
};

const log = (actorId: string | null, action: string, data: object) =>
  prisma.auditLog.create({
    data: {
      actorId,
      action,
      entityType: "System",
      entityId: "backup",
      data: data as never,
    },
  });

export const makeBackup: MakeBackup<void, { name: string }> = async (
  _args,
  context,
) => {
  const user = requirePermission(context.user, "system.backup");
  const res = await service("/backup", { method: "POST" });
  if (res.status === 409) throw fail(409, "BACKUP_BUSY");
  const body = await json<{ name: string }>(res);
  if (!res.ok) throw fail(500, "BACKUP_FAILED");
  await log(user.id, "system.backup", { file: body.name });
  return { name: body.name };
};

/**
 * Replace all data with a backup. Afterwards the server restarts, so new
 * changes to the database structure are applied to the restored data; everyone
 * may have to log in again.
 */
export const restoreBackup: RestoreBackup<
  { name: string; confirm: string },
  { safety: string | null }
> = async (rawArgs, context) => {
  const user = requirePermission(context.user, "system.backup");
  const { name } = ensureArgsSchemaOrThrowHttpError(
    z.object({ name: z.string().regex(NAME), confirm: z.literal("GENDAN") }),
    rawArgs,
  );
  await requireConfirmed(user.id);
  const res = await service(`/restore?name=${encodeURIComponent(name)}`, {
    method: "POST",
  });
  const body = await json<{
    error: string | null;
    safety: string | null;
    log?: string;
  }>(res);
  if (res.status === 409 && body.error === "newer")
    throw fail(409, "BACKUP_NEWER");
  if (res.status === 409) throw fail(409, "BACKUP_BUSY");
  if (!res.ok) {
    console.error("Restore failed:", body.log);
    throw fail(500, "RESTORE_FAILED");
  }

  // The database is now the restored one; connections to the old one are gone.
  forgetUnlocks();
  await prisma.$disconnect().catch(() => undefined);
  const by = { fullName: user.fullName, email: user.email };
  // The account may not exist in the restored data: who did it goes in data.
  await log(null, "system.restore", {
    file: name,
    safety: body.safety,
    by: user.fullName || user.email,
  }).catch((e) => console.error("Could not log the restore:", e));
  await notifyOwners(by, "whatRestore", { file: name });
  console.log(`Data restored from ${name} by ${user.email}. Restarting.`);
  // Docker starts the server again, which applies database changes first.
  setTimeout(() => process.exit(0), 1500);
  return { safety: body.safety };
};

// --- Files: plain HTTP routes, not operations ---------------------------------

type ApiUser = AuthUser | undefined;

async function checkFileAccess(user: ApiUser) {
  const u = requirePermission(user, "system.backup");
  await requireConfirmed(u.id);
  return u;
}

function sendError(res: Response, e: unknown) {
  const err = e as HttpError;
  res.status(err.statusCode ?? 500).json({
    code: (err.data as { code?: string } | undefined)?.code ?? "FAILED",
  });
}

export const downloadBackup: DownloadBackup = async (req, res, context) => {
  try {
    const user = await checkFileAccess(context.user);
    const name = String(req.query.name ?? "");
    if (!NAME.test(name)) throw fail(400, "BAD_NAME");
    const r = await service(`/download?name=${encodeURIComponent(name)}`);
    if (!r.ok || !r.body) throw fail(404, "NOT_FOUND");
    await log(user.id, "system.download", { file: name });
    await notifyOwners(user, "whatDownload", { file: name });
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    const len = r.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  } catch (e) {
    if (!res.headersSent) sendError(res, e);
    else res.end();
  }
};

export const uploadBackup: UploadBackup = async (
  req: Request,
  res,
  context,
) => {
  try {
    const user = await checkFileAccess(context.user);
    const length = req.headers["content-length"];
    if (!length) throw fail(411, "NO_LENGTH");
    const r = await service("/upload", {
      method: "POST",
      headers: {
        "Content-Length": length,
        "Content-Type": "application/octet-stream",
      },
      body: req as unknown as BodyInit,
      duplex: "half",
    });
    const body = await json<{ name?: string; error?: string }>(r);
    if (!r.ok)
      throw fail(
        r.status,
        body.error === "not_a_backup"
          ? "NOT_A_BACKUP"
          : r.status === 409
            ? "BACKUP_BUSY"
            : "UPLOAD_FAILED",
      );
    await log(user.id, "system.upload", { file: body.name });
    await notifyOwners(user, "whatUpload", { file: body.name! });
    res.json({ name: body.name });
  } catch (e) {
    sendError(res, e);
  }
};
