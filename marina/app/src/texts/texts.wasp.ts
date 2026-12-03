import { action, page, query, route, type Spec } from "@wasp.sh/spec";

import { TextsPage } from "./TextsPage" with { type: "ref" };
import {
  getChangedTexts,
  getEmailTexts,
  saveText,
} from "./operations" with { type: "ref" };

// Language fixes by the office: every text on the pages and in the emails.
export const textsSpec: Spec = [
  route(
    "AdminTextsRoute",
    "/admin/texts",
    page(TextsPage, { authRequired: true }),
  ),
  query(getChangedTexts, {
    entities: ["TextOverride", "Settings"],
    auth: false,
  }),
  query(getEmailTexts, { entities: ["TextOverride"] }),
  action(saveText, { entities: ["TextOverride", "AuditLog"] }),
];
