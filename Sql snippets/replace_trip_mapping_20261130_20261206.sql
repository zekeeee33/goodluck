-- Apply the exact-ISM driver mapping and per-trip allowances to Nov 30-Dec 6.
-- Exact-only behavior: unmapped current trips remain unchanged, and mapping
-- ISMs absent from the current trip data are reported but not inserted.
-- The six MUA528 rows listed under Raymon Bañas are separate payable trips;
-- matching rows are copied once, while the absent ISM 32295138 is not created.

begin;

lock table public.trips in share row exclusive mode;

alter table public.trips
    add column if not exists driver_allowance numeric(12, 2);

alter table public.trips
    drop constraint if exists trips_driver_allowance_nonnegative,
    add constraint trips_driver_allowance_nonnegative
        check (driver_allowance is null or driver_allowance >= 0);

create temporary table trip_real_mapping (
    ism_no text not null,
    driver_name text not null,
    truck_plate text not null,
    trailer_plate text not null,
    pallet_capacity integer not null check (pallet_capacity > 0),
    driver_allowance numeric(12, 2) not null check (driver_allowance >= 0),
    additional_payment boolean not null default false,
    primary key (ism_no, driver_name)
) on commit drop;

-- Worksheet labels resolve to existing registered driver names:
-- Jose Aspacio Jr. -> JOSE ASPACIO; Juit Tado -> JUJIT TADO;
-- Raymon Bañas -> REYMON BANAS.
insert into pg_temp.trip_real_mapping (
    ism_no, driver_name, truck_plate, trailer_plate,
    pallet_capacity, driver_allowance, additional_payment
) values
    ('32315697', 'Jovanie Mayores', 'LAQ8291', 'MUA508', 46, 900, false),
    ('32314941', 'Jovanie Mayores', 'LAQ8291', 'MUA508', 46, 900, false),
    ('32289056', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 900, false),
    ('32290755', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 900, false),
    ('32301222', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32304459', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32315698', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32314937', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32322289', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32314943', 'Jonathan Mamac', 'NJI1511', 'MUB285', 50, 1100, false),
    ('32295182', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32303496', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32309539', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32304457', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32321266', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32314936', 'Dandy Cabada', 'LAS5593', 'MUB666', 50, 1100, false),
    ('32290823', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32303497', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32307977', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32303691', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32320071', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32308432', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32322288', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32314939', 'JOSE ASPACIO', 'LAS5596', 'MUA551', 50, 1100, false),
    ('32295138', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 450, false),
    ('32290756', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 900, false),
    ('32298576', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 900, false),
    ('32303498', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 450, false),
    ('32309610', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 450, false),
    ('32304491', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 450, false),
    ('32321480', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 450, false),
    ('32314944', 'JUJIT TADO', 'LAO7098', 'MUA528', 46, 900, false),
    ('32295138', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 450, true),
    ('32298576', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 450, true),
    ('32309610', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 450, true),
    ('32304491', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 450, true),
    ('32321480', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 900, true),
    ('32314944', 'REYMON BANAS', 'LAO7098', 'MUA528', 46, 900, true),
    ('32289110', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 450, false),
    ('32284411', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 900, false),
    ('32302248', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 900, false),
    ('32303121', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 900, false),
    ('32316333', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 900, false),
    ('32308404', 'Joven Jay Baing', 'MAO 5280', 'MUB282', 36, 900, false),
    ('32258078', 'Walcher Caparos', 'LAO7425', 'MUA973', 36, 600, false),
    ('32297992', 'Walcher Caparos', 'LAO7425', 'MUA973', 36, 600, false),
    ('32303579', 'Walcher Caparos', 'LAO7425', 'MUA973', 36, 600, false),
    ('32303122', 'Walcher Caparos', 'LAO7425', 'MUA973', 36, 600, false),
    ('32295136', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32290660', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32302249', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32296836', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32314565', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32314872', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32320803', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32308403', 'Rey Madamba', 'LAS2007', 'MUA538', 36, 900, false),
    ('32295170', 'James Arabella', 'NJI1502', 'MUB106', 46, 900, false),
    ('32290671', 'James Arabella', 'NJI1502', 'MUB106', 46, 900, false),
    ('32316335', 'James Arabella', 'NJI1502', 'MUB106', 46, 900, false),
    ('32308431', 'James Arabella', 'NJI1502', 'MUB106', 46, 900, false),
    ('32290172', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 1100, false),
    ('32290146', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 1100, false),
    ('32290672', 'Nolito Samarca', 'LAS2006', 'MUB285', 50, 1100, false),
    ('32290775', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 1100, false),
    ('32290890', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 900, false),
    ('32290612', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 900, false),
    ('32290490', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 900, false),
    ('32320854', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 900, false),
    ('32314942', 'Nolito Samarca', 'LAS2006', 'MUA548', 46, 900, false),
    ('32291177', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false),
    ('32249144', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 200, false),
    ('32290669', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false),
    ('32304295', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false),
    ('32303690', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false),
    ('32320804', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false),
    ('32314938', 'Gerald Mediodia', 'LAO9202', 'MUA518', 46, 900, false);

create temporary table trip_real_mapping_resolved on commit drop as
select
    mapping.*,
    driver_match.match_count as driver_match_count,
    driver_match.resolved_id as driver_id,
    truck_match.match_count as truck_match_count,
    truck_match.resolved_id as vehicle_id,
    trailer_match.match_count as trailer_match_count,
    trailer_match.resolved_id as trailer_id
from pg_temp.trip_real_mapping as mapping
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(driver.id order by driver.id))[1] as resolved_id
    from public.drivers as driver
    where lower(btrim(driver.name)) = lower(btrim(mapping.driver_name))
) as driver_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(vehicle.id order by vehicle.id))[1] as resolved_id
    from public.vehicles as vehicle
    where upper(regexp_replace(btrim(vehicle.plate_number), '[[:space:]]+', '', 'g'))
        = upper(regexp_replace(btrim(mapping.truck_plate), '[[:space:]]+', '', 'g'))
) as truck_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(trailer.id order by trailer.id))[1] as resolved_id
    from public.trailers as trailer
    where upper(regexp_replace(btrim(trailer.plate_number), '[[:space:]]+', '', 'g'))
        = upper(regexp_replace(btrim(mapping.trailer_plate), '[[:space:]]+', '', 'g'))
) as trailer_match;

create temporary table trip_real_mapping_targets on commit drop as
select
    trip.id as trip_id,
    mapping.ism_no,
    mapping.driver_name,
    mapping.truck_plate,
    mapping.trailer_plate,
    mapping.pallet_capacity,
    mapping.driver_allowance,
    mapping.driver_id,
    mapping.vehicle_id,
    mapping.trailer_id,
    mapping.driver_match_count,
    mapping.truck_match_count,
    mapping.trailer_match_count
from pg_temp.trip_real_mapping_resolved as mapping
join public.trips as trip
  on upper(btrim(coalesce(trip.ism_no, ''))) = upper(btrim(mapping.ism_no))
 and coalesce(trip.trip_date, trip.shipment_date)
       between date '2026-11-30' and date '2026-12-06'
where not mapping.additional_payment
  and not exists (
      select 1
      from pg_temp.trip_real_mapping_resolved as additional
      where additional.ism_no = mapping.ism_no
        and additional.additional_payment
        and trip.driver_id = additional.driver_id
  );

do $$
declare
    matched_trip_count integer;
    additional_match_count integer;
    registry_issue_count integer;
    registry_issue_details text;
    additional_issue_count integer;
    additional_issue_details text;
begin
    select count(*) into matched_trip_count
    from pg_temp.trip_real_mapping_targets;

    if matched_trip_count <> 62
       or (select count(distinct ism_no) from pg_temp.trip_real_mapping_targets) <> 62 then
        raise exception
            'Expected 62 exact-ISM trip matches; found % target rows',
            matched_trip_count;
    end if;

    select count(*) into registry_issue_count
    from pg_temp.trip_real_mapping_targets
    where driver_match_count <> 1
       or truck_match_count <> 1
       or trailer_match_count <> 1;

    if registry_issue_count > 0 then
        select string_agg(issue, '; ' order by ism_no)
        into registry_issue_details
        from (
            select
                ism_no,
                format(
                    'ISM %s: driver "%s" matches=%s, truck "%s" matches=%s, trailer "%s" matches=%s',
                    ism_no,
                    driver_name,
                    driver_match_count,
                    truck_plate,
                    truck_match_count,
                    trailer_plate,
                    trailer_match_count
                ) as issue
            from pg_temp.trip_real_mapping_targets
            where driver_match_count <> 1
               or truck_match_count <> 1
               or trailer_match_count <> 1
            order by ism_no
            limit 10
        ) as issues;

        raise exception
            'Mapping stopped: % exact-match registry rows are missing or ambiguous. First affected rows: %',
            registry_issue_count,
            registry_issue_details;
    end if;

    select count(*) into additional_issue_count
    from pg_temp.trip_real_mapping_resolved as additional
    join pg_temp.trip_real_mapping_targets as target
      on target.ism_no = additional.ism_no
    where additional.additional_payment
      and (
          additional.driver_match_count <> 1
          or additional.driver_id = target.driver_id
      );

    if additional_issue_count > 0 then
        select string_agg(issue, '; ' order by ism_no)
        into additional_issue_details
        from (
            select
                additional.ism_no,
                format(
                    'ISM %s: additional driver "%s" matches=%s, same driver as primary=%s',
                    additional.ism_no,
                    additional.driver_name,
                    additional.driver_match_count,
                    additional.driver_id = target.driver_id
                ) as issue
            from pg_temp.trip_real_mapping_resolved as additional
            join pg_temp.trip_real_mapping_targets as target
              on target.ism_no = additional.ism_no
            where additional.additional_payment
              and (
                  additional.driver_match_count <> 1
                  or additional.driver_id = target.driver_id
              )
            order by additional.ism_no
            limit 10
        ) as issues;

        raise exception
            'Mapping stopped: % additional-payment driver rows are missing or ambiguous. First affected rows: %',
            additional_issue_count,
            additional_issue_details;
    end if;

    select count(*) into additional_match_count
    from pg_temp.trip_real_mapping_resolved as additional
    where additional.additional_payment
      and exists (
          select 1 from pg_temp.trip_real_mapping_targets as target
          where target.ism_no = additional.ism_no
      );

    if additional_match_count <> 5 then
        raise exception
            'Expected 5 exact MUA528 additional-payment rows; found %',
            additional_match_count;
    end if;

    if exists (
        select 1
        from pg_temp.trip_real_mapping_targets as target
        join public.trips as trip on trip.id = target.trip_id
        where trip.dispatch_movement_id is not null
    ) then
        raise exception
            'Mapping stopped: one or more matching trips are linked to completed dispatch movements.';
    end if;

    if exists (
        select 1
        from pg_temp.trip_real_mapping_targets as target
        join public.payroll_items as item on item.trip_id = target.trip_id
        join public.payroll_periods as period
          on period.id = item.payroll_period_id
        where period.status in ('reviewed', 'finalized')
    ) then
        raise exception
            'Mapping stopped: one or more matching trips are already in reviewed or finalized payroll.';
    end if;
end;
$$;

update public.trips as trip
set vehicle_id = target.vehicle_id,
    truck_id = target.vehicle_id,
    trailer_id = target.trailer_id,
    driver_id = target.driver_id,
    driver_name = target.driver_name,
    plate_no = target.truck_plate,
    trailer_plate_no = target.trailer_plate,
    pallet_capacity = target.pallet_capacity,
    driver_allowance = target.driver_allowance,
    trailer_review_required = false
from pg_temp.trip_real_mapping_targets as target
where trip.id = target.trip_id;

insert into public.trips (
    vehicle_id, driver_id, record_date, ism_no, shipment_date, time_in, time_out,
    origin, destination, route_id, truck_id, trailer_id, route_number, route_pair,
    pallet_capacity, driver_allowance, truck_route_rate_id, truck_route_rate,
    trip_rate_review_required, trailer_review_required, plate_no, load_details,
    driver_name, trip_fuel, route, start_odometer, end_odometer, trip_date, notes,
    trip_classification, trailer_plate_no, created_by, manifest_object_path
)
select
    base.vehicle_id,
    additional.driver_id,
    base.record_date,
    base.ism_no,
    base.shipment_date,
    base.time_in,
    base.time_out,
    base.origin,
    base.destination,
    base.route_id,
    base.truck_id,
    base.trailer_id,
    base.route_number,
    base.route_pair,
    additional.pallet_capacity,
    additional.driver_allowance,
    base.truck_route_rate_id,
    base.truck_route_rate,
    base.trip_rate_review_required,
    false,
    additional.truck_plate,
    base.load_details,
    additional.driver_name,
    base.trip_fuel,
    base.route,
    base.start_odometer,
    base.end_odometer,
    base.trip_date,
    base.notes,
    base.trip_classification,
    additional.trailer_plate,
    base.created_by,
    base.manifest_object_path
from pg_temp.trip_real_mapping_targets as target
join public.trips as base on base.id = target.trip_id
join pg_temp.trip_real_mapping_resolved as additional
  on additional.ism_no = target.ism_no
 and additional.additional_payment
where not exists (
    select 1
    from public.trips as existing
    where upper(btrim(coalesce(existing.ism_no, ''))) = upper(btrim(target.ism_no))
      and coalesce(existing.trip_date, existing.shipment_date)
            = coalesce(base.trip_date, base.shipment_date)
      and existing.driver_id = additional.driver_id
);

do $$
begin
    if exists (
        select 1
        from pg_temp.trip_real_mapping_resolved as additional
        join pg_temp.trip_real_mapping_targets as target
          on target.ism_no = additional.ism_no
        where additional.additional_payment
          and (
              select count(*)
              from public.trips as trip
              where upper(btrim(coalesce(trip.ism_no, ''))) = upper(btrim(target.ism_no))
                and coalesce(trip.trip_date, trip.shipment_date)
                      between date '2026-11-30' and date '2026-12-06'
                and trip.driver_id = additional.driver_id
          ) <> 1
    ) then
        raise exception
            'Mapping stopped: each matched additional-payment ISM must have exactly one trip row per driver.';
    end if;
end;
$$;

select
    trip.id as trip_id,
    coalesce(trip.trip_date, trip.shipment_date) as trip_date,
    trip.ism_no,
    trip.driver_name,
    coalesce(truck.plate_number, trip.plate_no) as truck_plate,
    coalesce(trailer.plate_number, trip.trailer_plate_no) as trailer_plate,
    trip.pallet_capacity,
    trip.driver_allowance
from public.trips as trip
left join public.vehicles as truck on truck.id = coalesce(trip.truck_id, trip.vehicle_id)
left join public.trailers as trailer on trailer.id = trip.trailer_id
where coalesce(trip.trip_date, trip.shipment_date)
          between date '2026-11-30' and date '2026-12-06'
  and upper(btrim(coalesce(trip.ism_no, ''))) in (
      select upper(btrim(ism_no)) from pg_temp.trip_real_mapping
  )
order by trip_date, trip.ism_no, trip.driver_name, trip.id;

select
    mapping.ism_no,
    mapping.driver_name,
    mapping.driver_allowance
from pg_temp.trip_real_mapping as mapping
where not exists (
    select 1
    from public.trips as trip
    where upper(btrim(coalesce(trip.ism_no, ''))) = upper(btrim(mapping.ism_no))
      and coalesce(trip.trip_date, trip.shipment_date)
            between date '2026-11-30' and date '2026-12-06'
)
order by mapping.ism_no, mapping.driver_name;

select
    trip.id as trip_id,
    trip.ism_no,
    trip.driver_name,
    coalesce(truck.plate_number, trip.plate_no) as truck_plate,
    coalesce(trailer.plate_number, trip.trailer_plate_no) as trailer_plate
from public.trips as trip
left join public.vehicles as truck on truck.id = coalesce(trip.truck_id, trip.vehicle_id)
left join public.trailers as trailer on trailer.id = trip.trailer_id
where coalesce(trip.trip_date, trip.shipment_date)
          between date '2026-11-30' and date '2026-12-06'
  and nullif(btrim(coalesce(trip.ism_no, '')), '') is not null
  and upper(btrim(trip.ism_no)) not in (
      select upper(btrim(ism_no)) from pg_temp.trip_real_mapping
  )
order by trip.ism_no, trip.id;

commit;
