-- Jose Aspacio's MUA551 trips use the 50-pallet allowance capacity.
-- Run this for an existing draft payroll, then refresh the report.

begin;

do $$
declare
    updated_trip_count integer;
begin
    update public.trips as trip
    set pallet_capacity = 50
    where coalesce(trip.trip_date, trip.shipment_date)
              between date '2026-11-30' and date '2026-12-06'
      and upper(btrim(coalesce(trip.ism_no, ''))) in (
          '32290823',
          '32303497',
          '32307977',
          '32303691',
          '32320071',
          '32308432',
          '32322288',
          '32314939'
      )
      and (
          upper(regexp_replace(
              btrim(coalesce(trip.trailer_plate_no, '')),
              '[[:space:]]+',
              '',
              'g'
          )) = 'MUA551'
          or exists (
              select 1
              from public.trailers as trailer
              where trailer.id = trip.trailer_id
                and upper(regexp_replace(
                    btrim(trailer.plate_number),
                    '[[:space:]]+',
                    '',
                    'g'
                )) = 'MUA551'
          )
      );

    get diagnostics updated_trip_count = row_count;

    if updated_trip_count <> 8 then
        raise exception
            'Expected to correct 8 Jose Aspacio MUA551 trips; updated %',
            updated_trip_count;
    end if;
end;
$$;

select
    id as trip_id,
    trip_date,
    ism_no,
    driver_name,
    trailer_plate_no,
    pallet_capacity,
    trip_classification
from public.trips
where coalesce(trip_date, shipment_date)
          between date '2026-11-30' and date '2026-12-06'
  and upper(btrim(coalesce(ism_no, ''))) in (
      '32290823',
      '32303497',
      '32307977',
      '32303691',
      '32320071',
      '32308432',
      '32322288',
      '32314939'
  )
order by trip_date, ism_no;

commit;
