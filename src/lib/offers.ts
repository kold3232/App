import { supabase } from './supabase';

// What people agree to. It is kept with their choice, so if the words change,
// what each person was shown is still on record.
export const OFFERS_WORDING = 'Send me offers and news from RockServ on my phone. I can turn this off in Account.';

/** Whether this account has agreed to offers. Null if it could not be read. */
export async function fetchOffersChoice(userId: string): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('offer_choices')
    .select('agreed')
    .eq('user_id', userId)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  return error ? null : !!data?.agreed;
}

export async function setOffersChoice(agreed: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('set_offers', { p_agreed: agreed, p_wording: OFFERS_WORDING });
  return !error;
}
