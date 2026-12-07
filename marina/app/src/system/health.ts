import type { Request, Response } from "express";
import { prisma } from "wasp/server";
import type { HealthCheck } from "wasp/server/api";

/**
 * GET /health: 200 when the server answers and can reach the database, else
 * 503. Used by the watchdog (deploy/production/watchdog.mjs), which restarts
 * the server when this keeps failing.
 */
export const healthCheck: HealthCheck = async (
  _req: Request,
  res: Response,
) => {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("database timeout")), 5000),
      ),
    ]);
    res.set("Cache-Control", "no-store").json({ ok: true });
  } catch {
    res.status(503).set("Cache-Control", "no-store").json({ ok: false });
  }
};
