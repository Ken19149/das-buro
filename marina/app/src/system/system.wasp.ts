import { action, api, page, query, route, type Spec } from "@wasp.sh/spec";

import { healthCheck } from "./health" with { type: "ref" };
import { SystemPage } from "./SystemPage" with { type: "ref" };
import { RolesPage } from "./RolesPage" with { type: "ref" };
import {
  confirmIdentity,
  getIdentityStatus,
} from "./guard" with { type: "ref" };
import {
  getConnections,
  getStaffList,
  saveResendKey,
  saveSender,
  saveStripeKey,
  saveStripeWebhookSecret,
  sendTestEmail,
} from "./operations" with { type: "ref" };
import {
  downloadBackup,
  getBackups,
  makeBackup,
  restoreBackup,
  uploadBackup,
} from "./backups" with { type: "ref" };

// System administration: connections (API keys), backups, roles.
export const systemSpec: Spec = [
  route(
    "AdminSystemRoute",
    "/admin/system",
    page(SystemPage, { authRequired: true }),
  ),
  route(
    "AdminRolesRoute",
    "/admin/roles",
    page(RolesPage, { authRequired: true }),
  ),
  query(getIdentityStatus, { entities: ["TwoFactor"] }),
  action(confirmIdentity, { entities: ["TwoFactor"] }),
  query(getConnections, { entities: ["SystemSetting"] }),
  query(getStaffList, { entities: ["User", "TwoFactor"] }),
  action(saveStripeKey, { entities: ["SystemSetting", "AuditLog"] }),
  action(saveStripeWebhookSecret, { entities: ["SystemSetting", "AuditLog"] }),
  action(saveResendKey, { entities: ["SystemSetting", "AuditLog"] }),
  action(saveSender, { entities: ["SystemSetting", "AuditLog"] }),
  action(sendTestEmail, { entities: [] }),
  query(getBackups, { entities: [] }),
  action(makeBackup, { entities: ["AuditLog"] }),
  action(restoreBackup, { entities: ["AuditLog"] }),
  api("GET", "/system/backups/download", downloadBackup, { auth: true }),
  api("POST", "/system/backups/upload", uploadBackup, { auth: true }),
  api("GET", "/health", healthCheck, { auth: false }),
];
