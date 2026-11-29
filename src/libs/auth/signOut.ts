export async function signOutWithCleanup(
  signOut: () => Promise<{ error: unknown | null }>,
  clearSessionCache: () => void,
): Promise<void> {
  const { error } = await signOut();
  if (error) throw error;
  clearSessionCache();
}
