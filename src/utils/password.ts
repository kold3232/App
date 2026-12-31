// For new passwords only. Logging in must never check this: an older, shorter
// password still works until its owner changes it. Supabase has its own minimum
// under Authentication, which should say the same.
export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_RULE = `At least ${MIN_PASSWORD_LENGTH} characters`;

/** Something has been typed, but not enough of it yet. */
export const isTooShort = (password: string) => password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
