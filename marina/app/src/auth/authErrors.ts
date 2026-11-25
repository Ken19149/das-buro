// Wasp's own password rules (min. 8 characters, at least one digit), checked
// in the browser too so people see the reason next to the field, in Danish.

/** Translation key for what is wrong with a new password, or null. */
export function passwordErrorKey(password: string): string | null {
  if (password.length < 8) return "auth.signup.shortPassword";
  if (!/\d/.test(password)) return "auth.signup.passwordNeedsNumber";
  return null;
}

/**
 * Translation key for an error from Wasp's signup/reset endpoints. Wasp sends
 * English validation messages (e.g. "password must contain a number"); map the
 * known ones, so nothing ends as a vague "something went wrong".
 */
export function authErrorKey(err: unknown): {
  field: "email" | "password" | "general";
  key: string;
} {
  const e = err as {
    message?: string;
    data?: { message?: string; data?: { message?: string } };
  };
  const msg = [e?.data?.data?.message, e?.data?.message, e?.message]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (msg.includes("at least 8"))
    return { field: "password", key: "auth.signup.shortPassword" };
  if (msg.includes("contain a number"))
    return { field: "password", key: "auth.signup.passwordNeedsNumber" };
  if (msg.includes("valid email") || msg.includes("email must be present"))
    return { field: "email", key: "auth.signup.invalidEmail" };
  if (msg.includes("same identity"))
    return { field: "email", key: "auth.signup.emailInUse" };
  return { field: "general", key: "common.somethingWentWrong" };
}
