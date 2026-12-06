// Runs once when the server starts. A failure here must not stop the server.
import { env, prisma } from "wasp/server";
import {
  loadConnections,
  useWebsiteEmailSettings,
} from "../system/connections";
import { refreshTexts } from "./texts";

export const setupServer = async () => {
  await refreshTexts().catch((err) =>
    console.error("Could not load changed texts:", err),
  );
  useWebsiteEmailSettings();
  await loadConnections().catch((err) =>
    console.error("Could not load the connections:", err),
  );
  await ensureOwner().catch((err) =>
    console.error("Could not check the system administrators:", err),
  );
};

/**
 * There must be a system administrator. If there is none (a new installation,
 * or the first start after the role was added), the ADMIN_EMAILS accounts
 * become system administrators.
 */
async function ensureOwner() {
  if (await prisma.user.count({ where: { role: "OWNER", deletedAt: null } }))
    return;
  const emails = env.ADMIN_EMAILS.map((e) => e.toLowerCase());
  if (!emails.length) return;
  const { count } = await prisma.user.updateMany({
    where: { email: { in: emails }, deletedAt: null },
    data: { role: "OWNER" },
  });
  if (count)
    console.log(
      `${count} account(s) made system administrator (ADMIN_EMAILS).`,
    );
}
