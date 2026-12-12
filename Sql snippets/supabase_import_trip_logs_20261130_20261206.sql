-- Import the supplied trip logs for 2026-11-30 through 2026-12-06.
-- "Plate no." is the trailer plate; "Tractor head" is the truck plate.
-- The source contains 70 unique shipments; repeated status messages for an
-- ISM number are consolidated into one trip.
-- Apply the supplied driver/vehicle mapping only when the ISM matches exactly.
-- Eight mapping ISMs are absent from this import and eight import ISMs are
-- unmapped; do not infer substitutions. MUA528 crew trips use "Bañas & Tado".
-- The pasted plate columns are not consistently ordered; truck and trailer
-- fields here follow the registered plate assignments (MUA/MUB are trailers).
-- Mapping-only: 32290146, 32290172, 32290490, 32290612, 32290775, 32290890,
-- 32295138, 32320854. Unmapped import: 32249146, 32291172, 32295183,
-- 32298575, 32303499, 32308430, 32309612, 32326354.
-- Trailer capacity snapshots are taken from the supplied roster. Apply the
-- route/trailer and driver-allowance migrations before running this import.
-- Persist complete facility names in trips.origin and trips.destination;
-- warehouse codes are retained only as import and route-matching keys.
--
-- Safe to rerun: matching trips are updated by date, ISM number, and
-- normalized direction. Missing times/load details preserve existing values
-- on matched trips; new rows keep those optional fields NULL.
--
-- Shipment 32249144 has TIME OUT 13:26 and TIME IN 22:02 in the source;
-- both values are imported as written, despite their unusual order.

begin;

lock table public.trips in share row exclusive mode;

alter table public.trips
    add column if not exists trailer_plate_no text;

create temporary table trip_log_import_source (
    trip_date date not null,
    ism_no text not null,
    shipment_date date not null,
    time_in time without time zone,
    time_out time without time zone,
    origin text not null,
    destination text not null,
    load_details text,
    notes text,
    truck_plate text,
    driver_name text,
    trailer_plate text not null,
    pallet_capacity integer,
    primary key (trip_date, ism_no, origin, destination)
) on commit drop;

insert into pg_temp.trip_log_import_source (
    trip_date, ism_no, shipment_date, time_in, time_out,
    origin, destination, load_details, notes,
    truck_plate, driver_name, trailer_plate
) values
    ('2026-11-30', '32291172', '2026-11-30', '09:13', null,
     'GENSAN', 'DAV2', '1PALLET', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUB285'),
    ('2026-11-30', '32291177', '2026-11-30', '09:14', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-11-30', '32249146', '2026-11-30', '20:05', '11:28',
     'DAV2', 'DAV1', '50P COKE KASALO MTS HUSTLING', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUB285'),
    ('2026-11-30', '32249144', '2026-11-30', '22:02', '13:26',
     'DAV2', 'DAV1', '46P COKE KASALO MTS HUSTLING', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-11-30', '32284411', '2026-11-30', null, '17:00',
     'DAV2', 'GENSAN', '34P SPRITE 1.5L', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-11-30', '32295183', '2026-11-30', '19:45', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-11-30', '32289056', '2026-11-30', '19:50', null,
     'GENSAN', 'DAV2', '1PALETA', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-11-30', '32290756', '2026-11-30', null, '21:10',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-11-30', '32289110', '2026-11-30', '11:44', null,
     'GENSAN', 'DAV2', '1PALLET', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-11-30', '32258078', '2026-11-30', '20:55', null,
     'GENSAN', 'DAV1', '36P COKE TALL MTS', null,
     'LAO 7425', 'WALCHER CAPAROS', 'MUA973'),
    ('2026-11-30', '32290755', '2026-11-30', null, '21:30',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-11-30', '32297992', '2026-11-30', null, '23:01',
     'DAV1', 'GENSAN', '36P ROYAL LITRO FULLS', null,
     'LAO 7425', 'WALCHER CAPAROS', 'MUA973'),

    ('2026-12-01', '32290672', '2026-12-01', null, '01:22',
     'DAV1', 'GENSAN', '50P ROYAL KASALO FULLS', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUB285'),
    ('2026-12-01', '32290669', '2026-12-01', null, '02:19',
     'DAV1', 'GENSAN', '46P ROYAL LITRO FULLS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-12-01', '32295136', '2026-12-01', '03:20', null,
     'GENSAN', 'DAV1', '36P COKE TALL MTS 4P; ROYAL TALL MTS 32P', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-01', '32290660', '2026-12-01', null, '09:00',
     'DAV1', 'GENSAN', '36P ROYAL TALL FULLS', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),

    ('2026-12-02', '32290823', '2026-12-02', '06:41', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-02', '32295182', '2026-12-02', '06:46', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-02', '32298576', '2026-12-02', '07:36', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-02', '32303497', '2026-12-02', null, '09:19',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-02', '32303496', '2026-12-02', null, '09:42',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-02', '32302249', '2026-12-02', '09:40', null,
     'GENSAN', 'DAV1', '36P ROYAL TALL 6P COKE TALL 30P', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-02', '32295170', '2026-12-02', '10:20', null,
     'GENSAN', 'DAV1', '46P ROYAL LITRO 21P SPRITE LITRO 25P', null,
     'NJI 1502', 'JAMES ARABELLA', 'MUB106'),
    ('2026-12-02', '32303498', '2026-12-02', null, '11:19',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-02', '32296836', '2026-12-02', null, '11:20',
     'DAV1', 'GENSAN', '36P SPRITE LITRO', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-02', '32290671', '2026-12-02', null, '13:05',
     'DAV1', 'GENSAN', '46P ROYAL LITRO', null,
     'NJI 1502', 'JAMES ARABELLA', 'MUB106'),
    ('2026-12-02', '32303579', '2026-12-02', '19:25', null,
     'GENSAN', 'DAV1', '36P COKE TALL', null,
     'LAO 7425', 'WALCHER CAPAROS', 'MUA973'),
    ('2026-12-02', '32302248', '2026-12-02', '19:30', null,
     'GENSAN', 'DAV1', '36P COKE TALL', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-12-02', '32298575', '2026-12-02', '19:42', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),
    ('2026-12-02', '32304295', '2026-12-02', '19:43', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-12-02', '32303499', '2026-12-02', null, '20:59',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),
    ('2026-12-02', '32303121', '2026-12-02', null, '21:00',
     'DAV1', 'GENSAN', '36P COKE TALL', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-12-02', '32303690', '2026-12-02', null, '21:38',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-12-02', '32301222', '2026-12-02', '21:49', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-12-02', '32303122', '2026-12-02', null, '21:55',
     'DAV1', 'GENSAN', '36P COKE TALL', null,
     'LAO 7425', 'WALCHER CAPAROS', 'MUA973'),
    ('2026-12-02', '32304459', '2026-12-02', null, '21:55',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),

    ('2026-12-03', '32307977', '2026-12-03', '10:37', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-03', '32303691', '2026-12-03', null, '11:48',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-03', '32309539', '2026-12-03', '15:06', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-03', '32309610', '2026-12-03', '19:20', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-03', '32304457', '2026-12-03', null, '19:30',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-03', '32304491', '2026-12-03', null, '20:30',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-03', '32314565', '2026-12-03', '22:50', null,
     'GENSAN', 'DAV1', '36P ROYAL KASALO 3P COKE KASALO 33P', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-04', '32314872', '2026-12-04', null, '01:50',
     'DAV1', 'GENSAN', '36P COKE KASALO', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-04', '32309612', '2026-12-04', '08:43', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),
    ('2026-12-04', '32308430', '2026-12-04', null, '11:24',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),
    ('2026-12-04', '32316335', '2026-12-04', '19:21', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'NJI 1502', 'JAMES ARABELLA', 'MUB106'),
    ('2026-12-04', '32315698', '2026-12-04', '19:22', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-12-04', '32320071', '2026-12-04', '19:23', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-04', '32308431', '2026-12-04', null, '20:36',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'NJI 1502', 'JAMES ARABELLA', 'MUB106'),
    ('2026-12-04', '32314937', '2026-12-04', null, '21:33',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-12-04', '32316333', '2026-12-04', '22:00', null,
     'GENSAN', 'DAV1', '32P ROYAL LITRO 18P COKE TALL 14P', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-12-04', '32308432', '2026-12-04', null, '22:19',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-04', '32320804', '2026-12-04', '22:37', null,
     'GENSAN', 'DAV2', '46P COKE LITRO MTS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),

    ('2026-12-05', '32308404', '2026-12-05', null, '00:10',
     'DAV1', 'GENSAN', '36P COKE TALL', null,
     'MAO 5280', 'JOVEN JAY BAING', 'MUB282'),
    ('2026-12-05', '32320803', '2026-12-05', '00:15', null,
     'GENSAN', 'DAV1', '36P ROYAL TALL 18P SPRITE TALL 18P', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-05', '32308403', '2026-12-05', null, '03:00',
     'DAV1', 'GENSAN', '36P COKE TALL 4P ROYAL TALL 32P', null,
     'LAS 2007', 'REY MADAMBA', 'MUA538'),
    ('2026-12-05', '32314938', '2026-12-05', null, '03:16',
     'DAV2', 'GENSAN', '46P COKE LITRO FULLS', null,
     'LAO 9202', 'GERALD MEDIODIA', 'MUA518'),
    ('2026-12-05', '32321266', '2026-12-05', '08:22', null,
     'GENSAN', 'DAV2', '50P COKE LITRO MTS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-05', '32314936', '2026-12-05', null, '11:12',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5593', 'DANDY CABADA', 'MUB666'),
    ('2026-12-05', '32322288', '2026-12-05', '16:28', null,
     'GENSAN', 'DAV2', '32P COKE LITRO MTS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-05', '32314939', '2026-12-05', null, '20:02',
     'DAV2', 'GENSAN', '50P COKE LITRO FULLS', null,
     'LAS 5596', 'Jose Aspacio Jr.', 'MUA551'),
    ('2026-12-05', '32315697', '2026-12-05', '22:10', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'LAQ8291', 'Jovanie Mayores', 'MUA508'),
    ('2026-12-05', '32326354', '2026-12-05', '22:40', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),
    ('2026-12-05', '32314941', '2026-12-05', null, '23:15',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'LAQ8291', 'Jovanie Mayores', 'MUA508'),
    ('2026-12-05', '32321480', '2026-12-05', '23:25', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-05', '32322289', '2026-12-05', '23:35', null,
     'GENSAN', 'DAV2', '46P COKE LITRO', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285'),
    ('2026-12-05', '32314942', '2026-12-05', null, '00:20',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'LAS 2006', 'NOLITO SAMARCA', 'MUA548'),

    ('2026-12-06', '32314944', '2026-12-06', null, '00:45',
     'DAV2', 'GENSAN', '46P COKE LITRO', null,
     'LAO 7098', 'Bañas & Tado', 'MUA528'),
    ('2026-12-06', '32314943', '2026-12-06', null, '01:25',
     'DAV2', 'GENSAN', '50P COKE LITRO', null,
     'NJI 1511', 'JONATHAN MAMAC', 'MUB285');

create temporary table trip_log_roster_capacity (
    trailer_plate text primary key,
    pallet_capacity integer not null check (pallet_capacity > 0)
) on commit drop;

insert into pg_temp.trip_log_roster_capacity (trailer_plate, pallet_capacity)
values
    ('MUA551', 50),
    ('MUB666', 50),
    ('MUB285', 50),
    ('MUA508', 46),
    ('MUA518', 46),
    ('MUA528', 46),
    ('MUA548', 46),
    ('MUA538', 36),
    ('MUA973', 36),
    ('MUB106', 46),
    ('MUB282', 36);

update pg_temp.trip_log_import_source as source
set pallet_capacity = roster.pallet_capacity
from pg_temp.trip_log_roster_capacity as roster
where upper(btrim(source.trailer_plate)) = upper(btrim(roster.trailer_plate));

create temporary table trip_log_import_resolved on commit drop as
select
    source.*,
    truck_match.match_count as truck_match_count,
    truck_match.resolved_id as vehicle_id,
    driver_match.match_count as driver_match_count,
    driver_match.resolved_id as driver_id,
    trailer_match.match_count as trailer_match_count,
    trailer_match.resolved_id as trailer_id,
    route_match.match_count as route_match_count,
    route_match.resolved_id as route_id,
    route_match.route_number,
    route_match.route_pair
from pg_temp.trip_log_import_source as source
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(vehicle.id order by vehicle.id))[1] as resolved_id
    from public.vehicles as vehicle
    where source.truck_plate is not null
      and upper(regexp_replace(btrim(vehicle.plate_number), '[[:space:]]+', '', 'g'))
          = upper(regexp_replace(btrim(source.truck_plate), '[[:space:]]+', '', 'g'))
) as truck_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(driver.id order by driver.id))[1] as resolved_id
    from public.drivers as driver
    where source.driver_name is not null
      and lower(btrim(driver.name)) = lower(btrim(source.driver_name))
) as driver_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(trailer.id order by trailer.id))[1] as resolved_id
    from public.trailers as trailer
    where upper(regexp_replace(btrim(trailer.plate_number), '[[:space:]]+', '', 'g'))
          = upper(regexp_replace(btrim(source.trailer_plate), '[[:space:]]+', '', 'g'))
) as trailer_match
cross join lateral (
    select
        count(*)::integer as match_count,
        (array_agg(route.id order by route.id))[1] as resolved_id,
        (array_agg(route.route_number order by route.id))[1] as route_number,
        (array_agg(route.route_pair order by route.id))[1] as route_pair
    from public.truck_routes as route
    where route.active is not false
      and route.origin_code = source.origin
      and route.destination_code = source.destination
) as route_match;

create temporary table trip_log_existing_keys on commit drop as
select
    trip.id,
    coalesce(trip.trip_date, trip.shipment_date) as trip_date,
    upper(btrim(coalesce(trip.ism_no, ''))) as ism_no,
    case
        when upper(regexp_replace(btrim(coalesce(trip.origin, '')), '[[:space:]]+', ' ', 'g'))
            = 'GENSAN DISTRIBUTION CENTER' then 'GENSAN'
        when upper(regexp_replace(btrim(coalesce(trip.origin, '')), '[[:space:]]+', ' ', 'g'))
            = 'DAVAO BOTTLING PLANT 1' then 'DAV1'
        when upper(regexp_replace(btrim(coalesce(trip.origin, '')), '[[:space:]]+', ' ', 'g'))
            = 'DAVAO BOTTLING PLANT 2' then 'DAV2'
        when upper(regexp_replace(btrim(coalesce(trip.origin, '')), '[[:space:]]+', ' ', 'g'))
            = 'PLAS ASTORGA' then 'PLAS'
        else upper(btrim(coalesce(trip.origin, '')))
    end as origin,
    case
        when upper(regexp_replace(btrim(coalesce(trip.destination, '')), '[[:space:]]+', ' ', 'g'))
            = 'GENSAN DISTRIBUTION CENTER' then 'GENSAN'
        when upper(regexp_replace(btrim(coalesce(trip.destination, '')), '[[:space:]]+', ' ', 'g'))
            = 'DAVAO BOTTLING PLANT 1' then 'DAV1'
        when upper(regexp_replace(btrim(coalesce(trip.destination, '')), '[[:space:]]+', ' ', 'g'))
            = 'DAVAO BOTTLING PLANT 2' then 'DAV2'
        when upper(regexp_replace(btrim(coalesce(trip.destination, '')), '[[:space:]]+', ' ', 'g'))
            = 'PLAS ASTORGA' then 'PLAS'
        else upper(btrim(coalesce(trip.destination, '')))
    end as destination
from public.trips as trip;

do $$
declare
    unresolved_trailers text;
    unresolved_routes text;
    duplicate_registries text;
    missing_trucks text;
    missing_drivers text;
begin
    select string_agg(
        format('%s (matches=%s)', trailer_plate, trailer_match_count),
        ', ' order by trailer_plate
    )
    into unresolved_trailers
    from pg_temp.trip_log_import_resolved
    where trailer_match_count <> 1;

    select string_agg(
        format('%s -> %s (matches=%s)', origin, destination, route_match_count),
        ', ' order by origin, destination
    )
    into unresolved_routes
    from pg_temp.trip_log_import_resolved
    where route_match_count <> 1;

    select string_agg(
        format('%s (truck matches=%s, driver matches=%s)',
            ism_no, truck_match_count, driver_match_count),
        ', ' order by ism_no
    )
    into duplicate_registries
    from pg_temp.trip_log_import_resolved
    where truck_match_count > 1 or driver_match_count > 1;

    if unresolved_trailers is not null or unresolved_routes is not null
       or duplicate_registries is not null then
        raise exception
            'Trip import stopped. Trailer issues: %. Route issues: %. Duplicate truck/driver matches: %.',
            coalesce(unresolved_trailers, 'none'),
            coalesce(unresolved_routes, 'none'),
            coalesce(duplicate_registries, 'none');
    end if;

    if exists (
        select 1
        from pg_temp.trip_log_import_resolved
        where pallet_capacity is null
    ) then
        raise exception
            'Trip import stopped: a source trailer has no capacity in the supplied roster.';
    end if;

    select string_agg(distinct truck_plate, ', ' order by truck_plate)
    into missing_trucks
    from pg_temp.trip_log_import_resolved
    where truck_plate is not null and truck_match_count = 0;

    select string_agg(distinct driver_name, ', ' order by driver_name)
    into missing_drivers
    from pg_temp.trip_log_import_resolved
    where driver_name is not null and driver_match_count = 0;

    if missing_trucks is not null then
        raise warning
            'Truck registry entries not found; source plate text will still be imported: %',
            missing_trucks;
    end if;
    if missing_drivers is not null then
        raise warning
            'Driver registry entries not found; source driver names will still be imported: %',
            missing_drivers;
    end if;

    if exists (
        select source.trip_date, source.ism_no, source.origin, source.destination
        from pg_temp.trip_log_import_resolved as source
        join pg_temp.trip_log_existing_keys as existing
          on existing.trip_date = source.trip_date
         and existing.ism_no = upper(btrim(source.ism_no))
         and existing.origin = source.origin
         and existing.destination = source.destination
        group by source.trip_date, source.ism_no, source.origin, source.destination
        having count(*) > 1
    ) then
        raise exception
            'Trip import stopped: multiple existing trips match a source row. Resolve those duplicates first.';
    end if;
end;
$$;

update public.trips as trip
set vehicle_id = case
        when source.truck_plate is not null then source.vehicle_id
        else trip.vehicle_id
    end,
    truck_id = case
        when source.truck_plate is not null then source.vehicle_id
        else coalesce(trip.truck_id, trip.vehicle_id)
    end,
    driver_id = case
        when source.driver_name is not null then source.driver_id
        else trip.driver_id
    end,
    trailer_id = source.trailer_id,
    trip_date = source.trip_date,
    shipment_date = source.shipment_date,
    time_in = coalesce(source.time_in, trip.time_in),
    time_out = coalesce(source.time_out, trip.time_out),
    origin = case source.origin
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.origin
    end,
    destination = case source.destination
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.destination
    end,
    route_id = source.route_id,
    route_number = source.route_number,
    route_pair = source.route_pair,
    route = case source.origin
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.origin
    end || ' to ' || case source.destination
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.destination
    end,
    pallet_capacity = source.pallet_capacity,
    trip_classification = coalesce(
        trip.trip_classification,
        public.classify_driver_trip(source.origin, source.destination)
    ),
    load_details = coalesce(source.load_details, trip.load_details),
    notes = case
        when source.notes is null then trip.notes
        when position(source.notes in coalesce(trip.notes, '')) > 0 then trip.notes
        when nullif(btrim(trip.notes), '') is null then source.notes
        else trip.notes || E'\n' || source.notes
    end,
    plate_no = coalesce(source.truck_plate, trip.plate_no),
    driver_name = coalesce(source.driver_name, trip.driver_name),
    trailer_plate_no = source.trailer_plate,
    trailer_review_required = false
from pg_temp.trip_log_import_resolved as source
join pg_temp.trip_log_existing_keys as existing
  on existing.trip_date = source.trip_date
 and existing.ism_no = upper(btrim(source.ism_no))
 and existing.origin = source.origin
 and existing.destination = source.destination
where trip.id = existing.id;

insert into public.trips (
    vehicle_id, driver_id, truck_id, trailer_id,
    trip_date, ism_no, shipment_date, time_in, time_out,
    origin, destination, route_id, route_number, route_pair, route,
    pallet_capacity, trip_classification,
    load_details, notes, plate_no, driver_name, trailer_plate_no,
    trip_rate_review_required, trailer_review_required
)
select
    source.vehicle_id,
    source.driver_id,
    source.vehicle_id,
    source.trailer_id,
    source.trip_date,
    source.ism_no,
    source.shipment_date,
    source.time_in,
    source.time_out,
    case source.origin
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.origin
    end,
    case source.destination
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.destination
    end,
    source.route_id,
    source.route_number,
    source.route_pair,
    case source.origin
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.origin
    end || ' to ' || case source.destination
        when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
        when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
        when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
        else source.destination
    end,
    source.pallet_capacity,
    public.classify_driver_trip(source.origin, source.destination),
    source.load_details,
    source.notes,
    source.truck_plate,
    source.driver_name,
    source.trailer_plate,
    true,
    false
from pg_temp.trip_log_import_resolved as source
where not exists (
    select 1
    from pg_temp.trip_log_existing_keys as existing
    where existing.trip_date = source.trip_date
      and existing.ism_no = upper(btrim(source.ism_no))
      and existing.origin = source.origin
      and existing.destination = source.destination
);

-- Review the imported or updated source rows. Existing rate snapshots and
-- revenue statuses are preserved; new rows remain rate-review pending.
select
    trip.id as trip_id,
    trip.trip_date,
    trip.ism_no,
    trip.time_in,
    trip.time_out,
    trip.origin,
    trip.destination,
    trip.driver_name,
    coalesce(truck.plate_number, trip.plate_no) as truck_plate,
    trailer.plate_number as trailer_plate,
    trip.pallet_capacity,
    trip.trip_classification,
    trip.load_details,
    trip.truck_route_rate,
    trip.trip_rate_review_required
from public.trips as trip
join pg_temp.trip_log_import_resolved as source
  on trip.trip_date = source.trip_date
 and upper(btrim(coalesce(trip.ism_no, ''))) = upper(btrim(source.ism_no))
 and trip.origin = case source.origin
     when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
     when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
     when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
     else source.origin
 end
 and trip.destination = case source.destination
     when 'GENSAN' then 'GENSAN DISTRIBUTION CENTER'
     when 'DAV1' then 'DAVAO BOTTLING PLANT 1'
     when 'DAV2' then 'DAVAO BOTTLING PLANT 2'
     else source.destination
 end
left join public.vehicles as truck
  on truck.id = coalesce(trip.truck_id, trip.vehicle_id)
left join public.trailers as trailer on trailer.id = trip.trailer_id
order by trip.trip_date, trip.ism_no;

commit;
