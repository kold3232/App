-- Jobs are paid by card in the app, so arranging cash is now refused in chat
-- and in job descriptions, the same way bank details already are. Asking "can
-- I pay cash?" used to be allowed because the app could not take payment then.
-- Same rules as src/utils/contactFilter.ts. Messages already sent stay.
create or replace function public.looks_like_payment_evasion(body text)
returns boolean
language plpgsql
immutable
as $$
begin
  if body is null then
    return false;
  end if;

  -- Money apps and bank details. Revolut in particular is how this would
  -- actually happen in Gibraltar.
  if body ~* '(revolut|pay\s*pal|venmo|zelle|cash\s*app\M|bizum|monzo|starling|transferwise|wise\.com|\miban\M|sort\s*code|bank\s*transfer|bank\s*details|account\s*(number|details)|swift\s*code)' then
    return true;
  end if;

  -- Taking it off the platform, said plainly. The trailing \M keeps "apple"
  -- and "apply" out of it.
  if body ~* '(off|outside|outside\s+of|away\s+from|without|bypass|bypassing|skip|skipping|avoid|avoiding|not\s+through)\s+(the\s+|this\s+)?app\M' then
    return true;
  end if;
  if body ~* 'off[\s-]*platform' then
    return true;
  end if;

  -- Cash, however it is asked for. Things that only have cash in the name (a
  -- cash register, a cash machine) are ordinary work and get through.
  if body ~* '\mcash\M(?!\s*(registers?|machines?|points?|desks?|box(es)?|drawers?|tills?|back)\M)' then
    return true;
  end if;
  if body ~* '(\men\s+efectivo|en\s+met[aá]lico|under\s+the\s+table|off\s+the\s+books|cash\s*in\s*hand|cash\s*job)' then
    return true;
  end if;

  -- Dealing directly. Narrow on purpose: "between us" and "go direct" are
  -- ordinary English ("I will go directly to the merchant for the tiles"), so
  -- only phrasings that name the payment or the deal count.
  if body ~* '(pay\s+(me|you)\s+direct(ly)?|deal\s+direct(ly)?|keep\s+it\s+between\s+us)' then
    return true;
  end if;

  return false;
end $$;
