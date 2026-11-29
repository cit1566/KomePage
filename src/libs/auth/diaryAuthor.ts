type AuthUser = { id?: unknown } | null | undefined;

/** A valid Supabase user session is required; the database enforces row ownership. */
export function canWriteDiary(user: AuthUser): boolean {
  return typeof user?.id === "string" && user.id.trim().length > 0;
}
