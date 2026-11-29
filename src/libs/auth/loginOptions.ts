export function createEmailOtpSignInOptions(emailRedirectTo: string) {
  return {
    emailRedirectTo,
    shouldCreateUser: false,
  } as const;
}
