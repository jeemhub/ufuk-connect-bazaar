begin;
create schema ufuk_archive;
revoke all on schema ufuk_archive from public, anon, authenticated;

create table ufuk_archive.alameer (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 actor uuid not null,
 fingerprint bytea unique not null,
 counts jsonb not null,
 payload jsonb not null
);
create table ufuk_archive.stock_log (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 actor uuid not null,
 changes jsonb not null
);
alter table ufuk_archive.alameer enable row level security;
alter table ufuk_archive.stock_log enable row level security;
revoke all on all tables in schema ufuk_archive from public, anon, authenticated;

create function public.alameer_archive(op text, arg jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 v_uid uuid := auth.uid();
 v_id bigint;
 v_counts jsonb;
 v_hash bytea;
 v_rows integer;
 v_data jsonb := arg->'tables';
begin
 if v_uid is null or public.has_role(v_uid,'admin') is not true then
  raise exception 'forbidden' using errcode='42501';
 end if;
 if op='list' then
  return (select coalesce(jsonb_agg(s order by s.id desc),'[]') from (
   select id,created_at,counts,actor from ufuk_archive.alameer
   where id < coalesce((arg->>'before')::bigint,9223372036854775807)
   order by id desc limit 25) s);
 elsif op='read' then
  return (select payload from ufuk_archive.alameer where id=(arg->>'id')::bigint);
 elsif op='archive' then
  if jsonb_typeof(v_data) is distinct from 'object' or
     jsonb_typeof(arg->'counts') is distinct from 'object' or
     not (v_data ?& array['item','person','sale','sale_menu','shop','shop_menu','mony']) or
     jsonb_array_length(v_data->'item')=0 or octet_length(arg::text)>25165824 or
     exists(select from jsonb_each(v_data) t where t.key <> all(array[
      'item','group','type','bar_code','fraa','sale','sale_menu','shop','shop_menu','person',
      'mony','blance_mony','blance_bank','sale_his','sale_menu_his','shop_his','shop_menu_his',
      'mony_his','sale_wait','sale1','sale_menu1','sale_menu_1','saler','notesf','equal',
      'equal_pr','jha_srf','jha_kbd','jha_imp','jha_shb']) or jsonb_typeof(t.value)<>'array') or
     exists(select from jsonb_each(v_data) t cross join lateral jsonb_array_elements(t.value) r
       where jsonb_typeof(r.value)<>'object' or r.value ?| array['pass','password','pwd','card_no','item_pic'])
  then raise exception 'invalid snapshot'; end if;
  select jsonb_object_agg(key,jsonb_array_length(value)) into v_counts from jsonb_each(v_data);
  v_hash := sha256(convert_to(v_data::text,'UTF8'));
  insert into ufuk_archive.alameer(actor,fingerprint,counts,payload)
   values (v_uid,v_hash,v_counts,jsonb_build_object('tables',v_data,'counts',arg->'counts'))
   on conflict(fingerprint) do nothing returning id into v_id;
  if v_id is null then
   select id into v_id from ufuk_archive.alameer where fingerprint=v_hash;
   return jsonb_build_object('id',v_id,'existing',true);
  end if;
  return jsonb_build_object('id',v_id,'existing',false);
 elsif op='stock' then
  if jsonb_typeof(arg) is distinct from 'array' or jsonb_array_length(arg) not between 1 and 10000
   or exists(select from jsonb_array_elements(arg) a where (a->>'qty')::int<0 or a->>'qty' is null
    or trim(coalesce(a->>'name',''))='' or a->>'id' is null) then raise exception 'invalid stock'; end if;
  update public.products p set stock=x.qty,name_data=x.name,updated_at=now()
   from jsonb_to_recordset(arg) x(id uuid,qty integer,name text,prev integer,old_name text,stamp timestamptz)
   where p.id=x.id and p.updated_at=x.stamp and p.stock=x.prev and p.name_data is not distinct from x.old_name;
  get diagnostics v_rows=row_count;
  if v_rows<>jsonb_array_length(arg) then raise exception 'stale or duplicate product'; end if;
  insert into ufuk_archive.stock_log(actor,changes) values(v_uid,arg);
  return to_jsonb(v_rows);
 end if;
 raise exception 'unknown operation';
end $$;
revoke all on function public.alameer_archive(text,jsonb) from public, anon, authenticated;
grant execute on function public.alameer_archive(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
