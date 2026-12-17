-- Live budget updates. Run once in the Supabase SQL Editor (safe to re-run).
-- Sends an EMPTY "something changed" ping to the public channel budget:<department_id>.
-- No row data leaves the database; the app refetches through Express, which checks the login.

create or replace function public.ping_budget(dept int) returns void
language sql security definer set search_path = '' as $$
  select realtime.send('{}'::jsonb, 'changed', 'budget:' || dept, false)
  where dept is not null;
$$;

create or replace function public.budget_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'item_catalog' then
    -- a price change alters the cost of every pending request for that item
    perform public.ping_budget(d.department_id)
    from (select distinct department_id from public.requests
          where item_id = new.item_id and status = 'Pending') d;
  elsif tg_op = 'DELETE' then
    perform public.ping_budget(old.department_id);
  else
    perform public.ping_budget(new.department_id);
  end if;
  return null;
end;
$$;

revoke execute on function public.ping_budget(int) from public, anon, authenticated;

drop trigger if exists requests_budget_ping on public.requests;
create trigger requests_budget_ping after insert or update or delete on public.requests
  for each row execute function public.budget_changed();

drop trigger if exists orders_budget_ping on public.orders;
create trigger orders_budget_ping after insert or update or delete on public.orders
  for each row execute function public.budget_changed();

drop trigger if exists department_budget_ping on public.department;
create trigger department_budget_ping after update of allocated_budget, remaining_budget on public.department
  for each row execute function public.budget_changed();

drop trigger if exists item_price_budget_ping on public.item_catalog;
create trigger item_price_budget_ping after update of unit_price on public.item_catalog
  for each row when (old.unit_price is distinct from new.unit_price)
  execute function public.budget_changed();
