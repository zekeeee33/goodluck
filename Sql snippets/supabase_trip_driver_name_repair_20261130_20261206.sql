-- Fill only the missing driver display names for the confirmed trailer
-- assignments dated November 30 through December 6, 2026.
-- Truck and trailer assignments are not modified.
--
-- Review the preview first. Change apply_changes to true and rerun this
-- script only after confirming the target trips.

begin;

lock table public.trips in share row exclusive mode;

create temporary table trip_driver_name_mapping (
    trailer_plate text primary key,
    driver_name text not null
) on commit drop;

insert into pg_temp.trip_driver_name_mapping (trailer_plate, driver_name)
values
    ('MUA528', 'Bañas & Tado'),
    ('MUB282', 'Baing/Querobin');

create temporary table trip_driver_name_options (
    apply_changes boolean not null
) on commit drop;

insert into pg_temp.trip_driver_name_options (apply_changes)
values (false);

create temporary table trip_driver_name_candidates on commit drop as
select
    trip.id as trip_id,
    coalesce(trip.shipment_date, trip.trip_date) as trip_date,
    trip.ism_no,
    trip.driver_name as previous_driver_name,
    trip.driver_id as previous_driver_id,
    trip.plate_no as truck_plate,
    mapping.trailer_plate,
    mapping.driver_name as proposed_driver_name,
    driver_match.match_count as driver_match_count,
    driver_match.resolved_id as proposed_driver_id
from public.trips as trip
join pg_temp.trip_driver_name_mapping as mapping
    on upper(btrim(coalesce(trip.trailer_plate_no, ''))) =
           upper(btrim(mapping.trailer_plate))
    or upper(btrim(coalesce(trip.plate_no, ''))) =
           upper(btrim(mapping.trailer_plate))
    or exists (
        select 1
        from public.trailers as trailer
        where trailer.id = trip.trailer_id
          and upper(btrim(trailer.plate_number)) =
              upper(btrim(mapping.trailer_plate))
    )
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(driver.id order by driver.id))[1] as resolved_id
    from public.drivers as driver
    where lower(btrim(driver.name)) = lower(btrim(mapping.driver_name))
) as driver_match
where coalesce(trip.shipment_date, trip.trip_date) >= date '2026-11-30'
  and coalesce(trip.shipment_date, trip.trip_date) < date '2026-12-07'
  and nullif(btrim(trip.driver_name), '') is null;

-- Preview the trips that would receive a driver display name.
select
    trip_id,
    trip_date,
    ism_no,
    truck_plate,
    trailer_plate,
    previous_driver_name,
    proposed_driver_name,
    driver_match_count
from pg_temp.trip_driver_name_candidates
order by trip_date, trip_id;

do $$
begin
    if not (select apply_changes from pg_temp.trip_driver_name_options) then
        raise notice 'Dry run only: set apply_changes to true after reviewing the preview.';
        return;
    end if;

    if not exists (select 1 from pg_temp.trip_driver_name_candidates) then
        raise exception 'No trips with missing driver names matched the supplied trailers and dates.';
    end if;

    if exists (
        select trip_id
        from pg_temp.trip_driver_name_candidates
        group by trip_id
        having count(*) > 1
    ) then
        raise exception 'Driver-name repair stopped; one or more trips matched multiple mappings.';
    end if;

    update public.trips as trip
    set driver_name = candidate.proposed_driver_name,
        driver_id = case
            when candidate.driver_match_count = 1 then candidate.proposed_driver_id
            else trip.driver_id
        end
    from pg_temp.trip_driver_name_candidates as candidate
    where trip.id = candidate.trip_id
      and nullif(btrim(trip.driver_name), '') is null;
end;
$$;

-- Show the current values after applying, or the unchanged values in dry-run.
select
    trip.id as trip_id,
    coalesce(trip.shipment_date, trip.trip_date) as trip_date,
    trip.ism_no,
    trip.driver_name,
    coalesce(truck.plate_number, trip.plate_no) as truck_plate,
    trailer.plate_number as trailer_plate
from pg_temp.trip_driver_name_candidates as candidate
join public.trips as trip on trip.id = candidate.trip_id
left join public.vehicles as truck
    on truck.id = coalesce(trip.truck_id, trip.vehicle_id)
left join public.trailers as trailer on trailer.id = trip.trailer_id
order by coalesce(trip.shipment_date, trip.trip_date), trip.id;

commit;
