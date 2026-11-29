type AuthUser = {
  app_metadata?: Record<string, unknown> | null;
} | null | undefined;

/** Only admin-managed app_metadata can grant diary author privileges. */
export function hasDiaryAuthorClaim(user: AuthUser): boolean {
  return user?.app_metadata?.diary_author === true;
}
