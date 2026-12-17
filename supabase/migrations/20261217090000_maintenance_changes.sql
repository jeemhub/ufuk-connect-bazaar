begin;

create table public.maintenance_changes (
  id bigint generated always as identity primary key,
  device_id uuid not null,
  action text not null check (action in ('edit','delete','restore_edit','restore_device')),
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid not null default auth.uid(),
  previous_data jsonb,
  next_data jsonb,
  deleted_events jsonb
);

alter table public.maintenance_changes enable row level security;
revoke all on public.maintenance_changes from public, anon, authenticated;

create function public.maintenance_list_changes()
returns table (
  id bigint, action text, changed_at timestamptz, device_id uuid,
  previous_data jsonb, next_data jsonb, current_data jsonb, event_count int
)
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select history.id, history.action, history.changed_at, history.device_id,
         history.previous_data, history.next_data, to_jsonb(device),
         jsonb_array_length(history.deleted_events)
  from public.maintenance_changes history
  left join public.maintenance_devices device on device.id = history.device_id
  where public.can_manage_maintenance(auth.uid())
  order by history.id desc limit 10
$$;

create function public.maintenance_apply_change(
  _device_id uuid, _action text, _expected_updated_at timestamptz,
  _fields jsonb default null, _change_id bigint default null
)
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
declare
  current_device public.maintenance_devices%rowtype;
  saved_device public.maintenance_devices%rowtype;
  history public.maintenance_changes%rowtype;
  event_copy jsonb;
  operation text := _action;
  values_to_save jsonb := _fields;
begin
  if not coalesce(public.can_manage_maintenance(auth.uid()),false) then
    raise exception using errcode = '42501', message = 'لا تملك صلاحية إدارة الصيانة';
  end if;

  perform pg_advisory_xact_lock(20261217, 1);
  select * into current_device from public.maintenance_devices where id = _device_id for update;
  if current_device.updated_at is distinct from _expected_updated_at then
    raise exception 'تغيّرت بيانات الجهاز. حدّث الصفحة وراجع البيانات قبل المتابعة';
  end if;

  if _action = 'restore' then
    select * into history from public.maintenance_changes where id = _change_id and device_id = _device_id;
    if not found then raise exception 'خرجت هذه العملية من سجل التغييرات'; end if;
    if history.action = 'delete' and history.deleted_events is not null and current_device.id is null then
      operation := 'restore_device';
    elsif history.action in ('edit','restore_edit') and current_device.id is not null then
      operation := 'restore_edit';
      values_to_save := history.previous_data;
    else
      raise exception 'تعذّرت استعادة هذه النسخة. حدّث السجل';
    end if;
  elsif _action is null or _action not in ('edit','delete') then
    raise exception 'عملية غير صالحة';
  end if;

  if operation = 'restore_device' then
    insert into public.maintenance_devices
      select restored.* from jsonb_populate_record(null::public.maintenance_devices, history.previous_data) restored
      returning * into saved_device;
    delete from public.maintenance_events where device_id = _device_id;
    insert into public.maintenance_events
      select * from jsonb_populate_recordset(null::public.maintenance_events, history.deleted_events);
    update public.maintenance_changes set deleted_events = null where id = history.id;
    update public.maintenance_devices set updated_at = clock_timestamp()
      where id = _device_id returning * into saved_device;
  elsif current_device.id is null then
    raise exception 'الجهاز غير موجود';
  elsif operation = 'delete' then
    select coalesce(jsonb_agg(to_jsonb(event)), '[]'::jsonb) into event_copy
      from public.maintenance_events event where device_id = _device_id;
    delete from public.maintenance_devices where id = _device_id;
  else
    if not coalesce(values_to_save ?& array['device_name','serial_number','owner_name','owner_phone','notes'],false) then
      raise exception 'بيانات الجهاز غير مكتملة';
    end if;
    update public.maintenance_devices set
      device_name = btrim(values_to_save->>'device_name'),
      serial_number = btrim(values_to_save->>'serial_number'),
      owner_name = btrim(values_to_save->>'owner_name'),
      owner_phone = btrim(values_to_save->>'owner_phone'),
      notes = coalesce(values_to_save->>'notes',''),
      updated_at = clock_timestamp()
    where id = _device_id returning * into saved_device;
    if to_jsonb(current_device) - 'updated_at' = to_jsonb(saved_device) - 'updated_at' then
      raise exception 'البيانات مطابقة للنسخة الحالية';
    end if;
  end if;

  insert into public.maintenance_changes(device_id,action,previous_data,next_data,deleted_events)
    values (_device_id, operation,
      case when current_device.id is not null then to_jsonb(current_device) end,
      case when saved_device.id is not null then to_jsonb(saved_device) end, event_copy);
  delete from public.maintenance_changes where id in (
    select id from public.maintenance_changes order by id desc offset 10
  );
end;
$$;

create or replace function public.maintenance_update_device(
  _device_id uuid, _device_name text, _serial_number text, _owner_name text,
  _owner_phone text, _notes text
)
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
begin
  perform public.maintenance_apply_change(_device_id, 'edit',
    (select updated_at from public.maintenance_devices where id = _device_id),
    jsonb_build_object('device_name',_device_name,'serial_number',_serial_number,
      'owner_name',_owner_name,'owner_phone',_owner_phone,'notes',_notes));
end;
$$;

revoke all on function public.maintenance_list_changes() from public, anon;
revoke all on function public.maintenance_apply_change(uuid,text,timestamptz,jsonb,bigint) from public, anon;
grant execute on function public.maintenance_list_changes() to authenticated;
grant execute on function public.maintenance_apply_change(uuid,text,timestamptz,jsonb,bigint) to authenticated;

commit;
