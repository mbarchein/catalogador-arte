-- La orientación de la obra (RF-228): nace sin revisar y su cambio queda en el historial.
\set ON_ERROR_STOP on
begin;

do $$
declare
  v_obra public.artworks;
begin
  insert into public.artworks (artist) values ('TEST') returning * into v_obra;
  if v_obra.orientation_determined then
    raise exception 'FAIL: una obra nueva nace con la orientación determinada';
  end if;
  update public.artworks set orientation_determined = true where catalog_id = v_obra.catalog_id;
  if not exists (select 1 from public.change_log
                  where column_name = 'orientation_determined' and new_value = 'true'
                    and row_key = v_obra.catalog_id) then
    raise exception 'FAIL: determinar la orientación no queda en el historial';
  end if;
  raise notice 'OK: la orientación nace sin revisar y su cambio queda anotado (RF-228)';
end $$;

rollback;
