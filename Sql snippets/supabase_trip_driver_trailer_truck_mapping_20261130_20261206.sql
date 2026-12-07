-- Map the supplied driver/trailer/tractor register onto matching trips
-- dated November 30 through December 6, 2026.
--
-- Match key: the trailer plate already present in plate_no, trailer_plate_no,
-- or the linked trailer. Review the dry-run output first. Change apply_changes
-- to true and rerun this script only after confirming the proposed rows.
-- Driver and truck plate text is saved even if its registry row is missing;
-- matching IDs are linked when unique, and duplicate matches stop the update.
--
-- Rows marked NO DRIVER have no driver or tractor plate in the supplied
-- register. For those rows, this script assigns only the trailer and removes
-- a trailer plate from plate_no unless an existing truck registry plate is
-- available. It does not infer a driver, tractor, pallet capacity, or rate.

begin;

lock table public.trips in share row exclusive mode;

create temporary table trip_asset_mapping (
    trailer_plate text primary key,
    driver_name text,
    truck_plate text
) on commit drop;

insert into pg_temp.trip_asset_mapping (trailer_plate, driver_name, truck_plate)
values
    ('MUA551', 'Jose Aspacio', 'LAS5596'),
    ('MUB666', 'Dandy Cabada', 'LAS5593'),
    ('MUB285', 'Jonathan Mamac', 'NJI1511'),
    ('MUA508', 'Jovanie Mayores', 'LAQ8291'),
    ('MUA518', 'Gerald Mediodia', 'LAO9202'),
    ('MUA528', 'Bañas & Tado', 'LAO7098'),
    ('MUA548', 'Nolito Samarca', 'LAS2006'),
    ('MUA538', 'Rey Madamba', 'LAS2007'),
    ('MUA973', 'Walcher Caparos', 'LAO7425'),
    ('MUB106', 'James Arabella', 'NJI1502'),
       ('MUB282', 'Baing/Querobin', 'MAO 5280');

create temporary table trip_asset_mapping_options (
    apply_changes boolean not null
) on commit drop;

insert into pg_temp.trip_asset_mapping_options (apply_changes)
values (false);

create temporary table trip_asset_mapping_resolution on commit drop as
select
    mapping.trailer_plate,
    mapping.driver_name,
    mapping.truck_plate,
    trailer_match.match_count as trailer_match_count,
    trailer_match.resolved_id as trailer_id,
    driver_match.match_count as driver_match_count,
    driver_match.resolved_id as driver_id,
    truck_match.match_count as truck_match_count,
    truck_match.resolved_id as truck_id
from pg_temp.trip_asset_mapping as mapping
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(trailer.id order by trailer.id))[1] as resolved_id
    from public.trailers as trailer
    where upper(btrim(trailer.plate_number)) = upper(btrim(mapping.trailer_plate))
) as trailer_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(driver.id order by driver.id))[1] as resolved_id
    from public.drivers as driver
    where mapping.driver_name is not null
      and lower(btrim(driver.name)) = lower(btrim(mapping.driver_name))
) as driver_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(vehicle.id order by vehicle.id))[1] as resolved_id
    from public.vehicles as vehicle
    where mapping.truck_plate is not null
      and upper(btrim(vehicle.plate_number)) = upper(btrim(mapping.truck_plate))
) as truck_match;

create temporary table trip_asset_mapping_candidates on commit drop as
select
    trip.id as trip_id,
    coalesce(trip.shipment_date, trip.trip_date) as trip_date,
    trip.ism_no,
    trip.driver_id as previous_driver_id,
    trip.driver_name as previous_driver_name,
    trip.vehicle_id as previous_vehicle_id,
    trip.truck_id as previous_truck_id,
    trip.trailer_id as previous_trailer_id,
    trip.plate_no as previous_plate_no,
    trip.trailer_plate_no as previous_trailer_plate_no,
    current_truck.plate_number as previous_registered_truck_plate,
    mapping.trailer_plate as proposed_trailer_plate,
    mapping.driver_name as proposed_driver_name,
    mapping.truck_plate as proposed_truck_plate,
    mapping.trailer_id as proposed_trailer_id,
    mapping.driver_id as proposed_driver_id,
    mapping.truck_id as proposed_truck_id,
    mapping.trailer_match_count,
    mapping.driver_match_count,
    mapping.truck_match_count
from public.trips as trip
left join public.trailers as current_trailer
    on current_trailer.id = trip.trailer_id
join pg_temp.trip_asset_mapping_resolution as mapping
    on upper(btrim(coalesce(trip.plate_no, ''))) =
           upper(btrim(mapping.trailer_plate))
    or upper(btrim(coalesce(trip.trailer_plate_no, ''))) =
           upper(btrim(mapping.trailer_plate))
    or upper(btrim(coalesce(current_trailer.plate_number, ''))) =
           upper(btrim(mapping.trailer_plate))
left join public.vehicles as current_truck
    on current_truck.id = coalesce(trip.truck_id, trip.vehicle_id)
where coalesce(trip.shipment_date, trip.trip_date) >= date '2026-11-30'
  and coalesce(trip.shipment_date, trip.trip_date) < date '2026-12-07';

-- Preview all mapping rows and their exact registry match counts.
select
    trailer_plate,
    driver_name,
    truck_plate,
    trailer_match_count,
    driver_match_count,
    truck_match_count
from pg_temp.trip_asset_mapping_resolution
order by trailer_plate;

-- Preview the trips in scope, including current and proposed assignments.
select
    trip_id,
    trip_date,
    ism_no,
    previous_driver_name,
    proposed_driver_name,
    previous_plate_no as current_plate_no,
    previous_registered_truck_plate as current_registered_truck,
    proposed_truck_plate,
    previous_trailer_plate_no as current_trailer_plate,
    proposed_trailer_plate,
    trailer_match_count,
    driver_match_count,
    truck_match_count
from pg_temp.trip_asset_mapping_candidates
order by trip_date, trip_id;

do $$
declare
    unresolved_mappings text;
begin
    if not (select apply_changes from pg_temp.trip_asset_mapping_options) then
        raise notice 'Dry run only: set apply_changes to true after reviewing the preview.';
        return;
    end if;

    select string_agg(
        format(
            '%s (trailer matches=%s, driver matches=%s, truck matches=%s)',
            trailer_plate,
            trailer_match_count,
            driver_match_count,
            truck_match_count
        ),
        '; '
        order by trailer_plate
    )
    into unresolved_mappings
    from pg_temp.trip_asset_mapping_resolution
    where trailer_match_count <> 1
       or (driver_name is not null and driver_match_count > 1)
       or (truck_plate is not null and truck_match_count > 1);

    if unresolved_mappings is not null then
        raise exception 'Trip asset mapping stopped; resolve registry matches first: %',
            unresolved_mappings;
    end if;

    if not exists (select 1 from pg_temp.trip_asset_mapping_candidates) then
        raise exception 'No trips matched the supplied trailer plates in the requested date range.';
    end if;

    if exists (
        select trip_id
        from pg_temp.trip_asset_mapping_candidates
        group by trip_id
        having count(*) > 1
    ) then
        raise exception 'Trip asset mapping stopped; one or more trips match multiple trailer mappings.';
    end if;

    update public.trips as trip
    set driver_id = case
            when candidate.proposed_driver_name is not null then
                case when candidate.driver_match_count = 1
                    then candidate.proposed_driver_id
                    else null
                end
            else trip.driver_id
        end,
        driver_name = coalesce(candidate.proposed_driver_name, trip.driver_name),
        vehicle_id = case
            when candidate.proposed_truck_plate is not null then
                case when candidate.truck_match_count = 1
                    then candidate.proposed_truck_id
                    else null
                end
            else trip.vehicle_id
        end,
        truck_id = case
            when candidate.proposed_truck_plate is not null then
                case when candidate.truck_match_count = 1
                    then candidate.proposed_truck_id
                    else null
                end
            else coalesce(trip.truck_id, trip.vehicle_id)
        end,
        trailer_id = candidate.proposed_trailer_id,
        plate_no = case
            when candidate.proposed_truck_plate is not null
                then candidate.proposed_truck_plate
            when upper(btrim(coalesce(trip.plate_no, ''))) =
                 upper(btrim(candidate.proposed_trailer_plate))
                then case
                    when candidate.previous_registered_truck_plate is not null
                     and upper(btrim(candidate.previous_registered_truck_plate)) <>
                         upper(btrim(candidate.proposed_trailer_plate))
                        then candidate.previous_registered_truck_plate
                    else null
                end
            else trip.plate_no
        end,
        trailer_plate_no = candidate.proposed_trailer_plate,
        trailer_review_required = false
    from pg_temp.trip_asset_mapping_candidates as candidate
    where trip.id = candidate.trip_id;
end;
$$;

-- Verify the final values when applying; on a dry run, the current values
-- remain unchanged and the proposed columns above are the preview.
select
    trip.id as trip_id,
    coalesce(trip.shipment_date, trip.trip_date) as trip_date,
    trip.ism_no,
    driver.name as driver_name,
    coalesce(truck.plate_number, trip.plate_no) as truck_plate,
    trailer.plate_number as trailer_plate,
    trip.trailer_review_required,
    trip.trip_rate_review_required,
    trip.truck_route_rate
from pg_temp.trip_asset_mapping_candidates as candidate
join public.trips as trip on trip.id = candidate.trip_id
left join public.drivers as driver on driver.id = trip.driver_id
left join public.vehicles as truck
    on truck.id = coalesce(trip.truck_id, trip.vehicle_id)
left join public.trailers as trailer on trailer.id = trip.trailer_id
order by coalesce(trip.shipment_date, trip.trip_date), trip.id;

commit;
