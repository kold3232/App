-- Deposits only on quotes of £250 or more, and never more than a quarter of the
-- quote. The screens say so while the business is typing; this is what makes it
-- true, including for phones still running an older version of the app.
create or replace function public.check_deposit_amount()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.deposit_amount is null then
    return new;
  end if;
  if new.deposit_amount <= 0 then
    raise exception 'A deposit has to be more than nothing.'
      using errcode = 'check_violation';
  end if;
  if new.deposit_amount < 0.30 then
    raise exception 'Card payments have to be at least £0.30, so a deposit cannot be less than that.'
      using errcode = 'check_violation';
  end if;
  if new.quoted_amount is null then
    raise exception 'Send the customer a quote before asking for a deposit.'
      using errcode = 'check_violation';
  end if;
  if new.quoted_amount < 250 then
    raise exception 'Deposits are only for quotes of £250 or more.'
      using errcode = 'check_violation';
  end if;
  if new.deposit_amount > new.quoted_amount * 0.25 then
    raise exception 'A deposit can be up to 25%% of the quote, so no more than £% here.', to_char(trunc(new.quoted_amount * 0.25, 2), 'FM999999990.00')
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- A new price can leave an unpaid deposit above the limit. It is dropped, and
-- the business can ask again. One already paid is left alone.
create or replace function public.drop_deposit_over_limit()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.deposit_amount is not null
     and new.deposit_paid_at is null
     and new.quoted_amount is distinct from old.quoted_amount
     and (coalesce(new.quoted_amount, 0) < 250 or new.deposit_amount > new.quoted_amount * 0.25) then
    new.deposit_amount := null;
    new.deposit_requested_at := null;
  end if;
  return new;
end $$;

-- Named to run after service_requests_field_ownership, which has the final say
-- on whether the price may change at all.
drop trigger if exists service_requests_validate_deposit_on_new_price on public.service_requests;
create trigger service_requests_validate_deposit_on_new_price
  before update of quoted_amount on public.service_requests
  for each row execute function public.drop_deposit_over_limit();
