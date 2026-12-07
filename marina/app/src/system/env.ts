import * as z from "zod";

export const systemEnvSchema = z.object({
  // The backup service (deploy/production/backup/service.py). Without a token
  // the System page can't show or restore backups (e.g. in development).
  BACKUP_URL: z.string().default("http://backup:8099"),
  BACKUP_TOKEN: z.string().optional(),
});
