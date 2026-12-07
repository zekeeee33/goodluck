-- Restore trailer assignments archived by the earlier duplicate-plate cleanup.
-- Run only when public.trip_trailer_plate_correction_audit exists.

begin;

lock table public.trips in share row exclusive mode;

do $$
begin
    if to_regclass('public.trip_trailer_plate_correction_audit') is null then
        raise exception
            'No archived trailer assignments found. The prior correction script must have been run first.';
    end if;
end;
$$;

alter table public.trip_trailer_plate_correction_audit
    add column if not exists restored_at timestamptz;

create temporary table archived_trailer_assignments on commit drop as
select
    trip.id as trip_id,
    trip.ism_no,
    trip.shipment_date,
    audit.previous_trailer_id,
    audit.previous_trailer_plate_no,
    audit.previous_trailer_review_required,
    coalesce(
        nullif(btrim(audit.previous_trailer_plate_no), ''),
        trailer.plate_number
    ) as restored_trailer_plate
from public.trip_trailer_plate_correction_audit as audit
join public.trips as trip on trip.id = audit.trip_id
join public.trailers as trailer on trailer.id = audit.previous_trailer_id
where trip.trailer_id is null
  and upper(btrim(trailer.plate_number)) = upper(btrim(audit.trailer_plate));

update public.trips as trip
set trailer_id = candidate.previous_trailer_id,
    trailer_plate_no = candidate.restored_trailer_plate,
    trailer_review_required = candidate.previous_trailer_review_required
from pg_temp.archived_trailer_assignments as candidate
where trip.id = candidate.trip_id
  and trip.trailer_id is null;

update public.trip_trailer_plate_correction_audit as audit
set restored_at = now()
from pg_temp.archived_trailer_assignments as candidate
where audit.trip_id = candidate.trip_id;

select
    trip_id,
    ism_no,
    shipment_date,
    restored_trailer_plate as trailer_plate,
    'RESTORED to trailer assignment' as result
from pg_temp.archived_trailer_assignments
order by shipment_date, trip_id;

commit;
