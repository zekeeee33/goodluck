-- Run after supabase_dispatch_completed_trip_deletion_migration.sql.
-- Allows administrators to remove open dispatch movements as well as completed
-- trips, while preserving financial-record protections for completed trips.

create or replace function public.admin_delete_dispatch_movement(
    p_movement_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
    movement public.dispatch_movements%rowtype;
    trip_id bigint;
    document_paths jsonb;
begin
    if not public.dispatch_is_admin() then
        raise exception 'Only an administrator can delete dispatch movements';
    end if;

    select * into movement
    from public.dispatch_movements
    where id = p_movement_id
    for update;
    if not found then raise exception 'Dispatch movement not found'; end if;

    trip_id := movement.canonical_trip_id;
    if movement.status = 'completed' and trip_id is null then
        raise exception 'The completed movement is missing its trip record';
    end if;

    select coalesce(jsonb_agg(document_path), '[]'::jsonb)
    into document_paths
    from unnest(array[
        movement.departure_manifest_path,
        movement.arrival_manifest_path,
        movement.fuel_invoice_path
    ]) as documents(document_path)
    where document_path is not null;

    perform set_config('app.allow_dispatch_audit_delete', 'on', true);
    delete from public.dispatch_movement_audit
    where movement_id = movement.id;

    if trip_id is not null then
        update public.trips
        set dispatch_movement_id = null
        where id = trip_id and dispatch_movement_id = movement.id;

        update public.dispatch_movements
        set canonical_trip_id = null,
            status = 'arrival_submitted',
            finalized_at = null,
            finalized_by = null
        where id = movement.id;

        delete from public.trips where id = trip_id;
    end if;
    delete from public.dispatch_movements where id = movement.id;

    return jsonb_build_object(
        'deleted', true,
        'trip_id', trip_id,
        'document_paths', document_paths
    );
exception
    when foreign_key_violation then
        if trip_id is not null then
            raise exception
                'This completed trip is referenced by payroll or other protected financial records and cannot be deleted.';
        end if;
        raise exception
            'This movement is linked to another record and cannot be deleted.';
end;
$$;

revoke all on function public.admin_delete_dispatch_movement(uuid)
    from public, anon;
grant execute on function public.admin_delete_dispatch_movement(uuid)
    to authenticated;
