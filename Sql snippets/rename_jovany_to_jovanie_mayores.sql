-- Correct the driver name in the driver registry and linked trip records.
-- Also correct payroll item and summary names. Archived reports and audit
-- history are preserved. Cash advances use driver_id, so their displayed
-- driver name follows the renamed registry record. Run after imports and
-- payroll tables are created; safe to rerun.

begin;

do $$
declare
    old_driver_id public.drivers.id%type;
    new_driver_id public.drivers.id%type;
    old_driver_count integer;
    new_driver_count integer;
    updated_trip_count integer;
    updated_payroll_item_count integer;
    updated_payroll_summary_count integer;
begin
    select count(*)
    into old_driver_count
    from public.drivers
    where upper(btrim(name)) = 'JOVANY MAYORES';

    select count(*)
    into new_driver_count
    from public.drivers
    where upper(btrim(name)) = 'JOVANIE MAYORES';

    if old_driver_count = 1 and new_driver_count = 0 then
        select id
        into old_driver_id
        from public.drivers
        where upper(btrim(name)) = 'JOVANY MAYORES';

        update public.drivers
        set name = 'JOVANIE MAYORES'
        where id = old_driver_id;
    elsif old_driver_count = 0 and new_driver_count = 1 then
        null;
    else
        raise exception
            'Expected one JOVANIE MAYORES driver and no duplicate; found old=% and corrected=%',
            old_driver_count,
            new_driver_count;
    end if;

    select id
    into new_driver_id
    from public.drivers
    where upper(btrim(name)) = 'JOVANIE MAYORES';

    update public.trips as trip
    set driver_id = new_driver_id,
        driver_name = 'JOVANIE MAYORES'
    where upper(btrim(coalesce(trip.driver_name, ''))) = 'JOVANY MAYORES'
       or (old_driver_id is not null and trip.driver_id = old_driver_id);

    get diagnostics updated_trip_count = row_count;

    update public.payroll_items as item
    set driver_id = new_driver_id,
        driver_name = 'JOVANIE MAYORES'
    where upper(btrim(item.driver_name)) = 'JOVANY MAYORES'
       or (old_driver_id is not null and item.driver_id = old_driver_id);

    get diagnostics updated_payroll_item_count = row_count;

    update public.payroll_summaries as summary
    set driver_id = new_driver_id,
        driver_name = 'JOVANIE MAYORES'
    where upper(btrim(summary.driver_name)) = 'JOVANY MAYORES'
       or (old_driver_id is not null and summary.driver_id = old_driver_id);

    get diagnostics updated_payroll_summary_count = row_count;

    raise notice
        'Updated % trips, % payroll items, and % payroll summaries to JOVANIE MAYORES',
        updated_trip_count,
        updated_payroll_item_count,
        updated_payroll_summary_count;
end;
$$;

select id, name
from public.drivers
where upper(btrim(name)) = 'JOVANIE MAYORES';

select id, trip_date, ism_no, driver_name, driver_id
from public.trips
where upper(btrim(coalesce(driver_name, ''))) = 'JOVANIE MAYORES'
order by trip_date, ism_no;

select id, payroll_period_id, trip_id, trip_date, ism_no, driver_name, driver_id
from public.payroll_items
where upper(btrim(driver_name)) = 'JOVANIE MAYORES'
order by payroll_period_id, trip_date, ism_no;

select id, payroll_period_id, driver_id, driver_name
from public.payroll_summaries
where upper(btrim(driver_name)) = 'JOVANIE MAYORES'
order by payroll_period_id;

select
    cash_advance.id,
    cash_advance.advance_date,
    cash_advance.amount,
    driver.name as driver_name,
    cash_advance.driver_id
from public.cash_advances as cash_advance
join public.drivers as driver on driver.id = cash_advance.driver_id
where upper(btrim(driver.name)) = 'JOVANIE MAYORES'
order by cash_advance.advance_date, cash_advance.id;

commit;
