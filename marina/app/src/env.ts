import { defineEnvValidationSchema } from "wasp/env";

import * as z from "zod";
import { authEnvSchema } from "./auth/env";
import { stripeEnvSchema } from "./payment/env";
import { systemEnvSchema } from "./system/env";

// Wasp merges this schema with its built-in env var validations and uses it
// to validate `process.env` at server startup. Access the validated env vars
// with `import { env } from 'wasp/server'` instead of using `process.env` directly.
// https://wasp.sh/docs/project/env-vars#custom-env-var-validations
export const serverEnvValidationSchema = defineEnvValidationSchema(
  z.object({
    ...authEnvSchema.shape,
    ...stripeEnvSchema.shape,
    ...systemEnvSchema.shape,
  }),
);

// Same as above, but for the client-side env vars (prefixed with `REACT_APP_`).
// Access the validated env vars with `import { env } from 'wasp/client'`.
export const clientEnvValidationSchema = defineEnvValidationSchema(
  z.object({}),
);
