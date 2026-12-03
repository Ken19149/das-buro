// Logins, logouts and failed attempts in the activity log (action "login.…").
import type { Request, RequestHandler } from "express";
import { prisma, type MiddlewareConfigFn } from "wasp/server";
import { loadSettings } from "../booking/queue";
import { audit } from "../server/audit";
import type { DeleteOldLoginsJob } from "wasp/server/jobs";

/** Failed attempts logged per account and hour: enough to see an attack. */
const MAX_FAILED_PER_HOUR = 20;

/** Node reads headers as latin1; Cloudflare sends UTF-8 ("Holbæk"). */
function decodeHeader(value: string) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.from(value, "latin1"),
    );
  } catch {
    return value;
  }
}

/** Where a request came from. The place is Cloudflare's estimate from the IP. */
export function clientInfo(req: Request) {
  const header = (name: string) => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const ip =
    header("cf-connecting-ip") ??
    header("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.ip;
  // City needs "Add visitor location headers" in Cloudflare (see README).
  const country = header("cf-ipcountry");
  const city = header("cf-ipcity");
  const place = [
    city && decodeHeader(city),
    country && country !== "XX" ? country : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  return {
    ip: ip?.slice(0, 64) ?? null,
    userAgent: header("user-agent")?.slice(0, 400) ?? null,
    place: place.slice(0, 100) || null,
  };
}

export async function logLogin(
  userId: string,
  action: "login.in" | "login.out" | "login.failed",
  req: Request,
  extra: Record<string, string> = {},
) {
  await audit(prisma, {
    actorId: action === "login.failed" ? null : userId,
    action,
    entityType: "User",
    entityId: userId,
    data: { ...clientInfo(req), ...extra },
  });
}

/**
 * Wrong passwords and logouts have no hook in Wasp, so watch their routes.
 * Added last to the global middleware: the body is already parsed.
 */
const watchLogins: RequestHandler = (req, res, next) => {
  const path = req.originalUrl.split("?")[0];
  const logError = (err: unknown) =>
    console.error("Could not write the login log:", err);
  if (req.method === "POST" && path.endsWith("/auth/email/login"))
    res.on("finish", () => {
      const email: unknown = req.body?.email;
      if (res.statusCode === 401 && typeof email === "string")
        void logFailed(req, email).catch(logError);
    });
  if (req.method === "POST" && path.endsWith("/auth/logout"))
    res.on("finish", () => {
      // Set by Wasp's own login check on that route.
      const user = (req as Request & { user?: { id: string } | null }).user;
      if (res.statusCode === 200 && user)
        void logLogin(user.id, "login.out", req).catch(logError);
    });
  next();
};

async function logFailed(req: Request, email: string) {
  const user = await prisma.user.findFirst({
    where: { email: email.trim().toLowerCase(), deletedAt: null },
    select: { id: true },
  });
  if (!user) return;
  const recent = await prisma.auditLog.count({
    where: {
      action: "login.failed",
      entityId: user.id,
      createdAt: { gt: new Date(Date.now() - 3600_000) },
    },
  });
  if (recent < MAX_FAILED_PER_HOUR)
    await logLogin(user.id, "login.failed", req);
}

export const serverMiddleware: MiddlewareConfigFn = (config) => {
  config.set("watchLogins", watchLogins);
  return config;
};

/** Daily: delete login details older than the setting (personal data). */
export const deleteOldLoginsJob: DeleteOldLoginsJob<
  never,
  { deleted: number }
> = async () => {
  const { loginHistoryDays } = await loadSettings(prisma);
  const before = new Date(Date.now() - loginHistoryDays * 86400_000);
  const [events, entries] = await prisma.$transaction([
    prisma.loginEvent.deleteMany({ where: { createdAt: { lt: before } } }),
    prisma.auditLog.deleteMany({
      where: { action: { startsWith: "login." }, createdAt: { lt: before } },
    }),
  ]);
  return { deleted: events.count + entries.count };
};
