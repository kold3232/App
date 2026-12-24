export const NOT_SIGNED_IN = 'You have been signed out. Sign in and try again.';

const TRY_AGAIN = 'Check your connection and try again.';

/**
 * What to tell someone when a change did not save.
 *
 * The database writes its own refusals in plain English ("Phone numbers cannot
 * be sent in RockServ chat"), so those are passed on. Everything else, such as
 * "TypeError: Network request failed", means nothing to the person reading it.
 */
export function saveError(error?: { code?: string; message: string } | null): string {
  const writtenForPeople =
    (error?.code === 'P0001' || error?.code === '23514') && !/violates|constraint/i.test(error.message);
  return writtenForPeople && error ? error.message : TRY_AGAIN;
}
