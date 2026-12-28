-- «Reverso verificado físicamente» (RF-225).
\set ON_ERROR_STOP on
begin;

do $$
declare v_obra public.artworks;
begin
  insert into public.artworks (artist) values ('TEST') returning * into v_obra;
  if v_obra.back_verified then
    raise exception 'FAIL: el reverso nace verificado sin que nadie lo haya mirado';
  end if;

  update public.artworks set back_verified = true where catalog_id = v_obra.catalog_id;
  if not exists (
    select 1 from public.change_log
     where row_key = v_obra.catalog_id and column_name = 'back_verified'
       and old_value = 'false' and new_value = 'true'
  ) then
    raise exception 'FAIL: verificar el reverso no queda en el historial';
  end if;
  raise notice 'OK: el reverso nace sin verificar, y verificarlo queda en el historial (RF-225)';

  update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_obra.catalog_id;
  update public.artworks set back_notes = 'sello' where catalog_id = v_obra.catalog_id
    returning * into v_obra;
  if v_obra.basic_updated_at is not distinct from '2020-01-01'::timestamptz then
    raise exception 'FAIL: las anotaciones del reverso no mueven la fecha básica (RF-802)';
  end if;
  begin
    update public.artworks set back_verified = false where catalog_id = v_obra.catalog_id;
    raise exception 'FAIL: se han aceptado anotaciones de un reverso sin verificar';
  exception when check_violation then null;
  end;
  raise notice 'OK: las anotaciones necesitan la marca y mueven la fecha básica (RF-225, RF-802)';
end $$;

rollback;
