begin;
create unique index maintenance_devices_known_serial_unique
on public.maintenance_devices (lower(btrim(serial_number)))
where btrim(serial_number) <> 'غير معروف';
drop index public.maintenance_devices_serial_unique;
alter index public.maintenance_devices_known_serial_unique rename to maintenance_devices_serial_unique;
commit;
