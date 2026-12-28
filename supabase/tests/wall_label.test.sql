-- La cartela de la obra (RF-223) y su efecto en la fecha básica (RF-802).
\set ON_ERROR_STOP on
begin;

do $$
declare
  v_id     text;
  v_obra   public.artworks;
  v_cambio text;
begin
  insert into public.artworks (artist) values ('TEST') returning * into v_obra;
  v_id := v_obra.catalog_id;
  if v_obra.wall_label or v_obra.wall_label_notes <> '' then
    raise exception 'FAIL: la cartela no nace sin marcar';
  end if;

  begin
    update public.artworks set wall_label_notes = 'manuscrita' where catalog_id = v_id;
    raise exception 'FAIL: se han aceptado observaciones sin cartela';
  exception when check_violation then null;
  end;
  raise notice 'OK: las observaciones necesitan la marca (RF-223)';

  foreach v_cambio in array array[
    $q$wall_label = true$q$,
    $q$wall_label_notes = 'manuscrita'$q$
  ] loop
    update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_id;
    execute format('update public.artworks set %s where catalog_id = %L', v_cambio, v_id);
    select * into v_obra from public.artworks where catalog_id = v_id;
    if v_obra.basic_updated_at is not distinct from '2020-01-01'::timestamptz then
      raise exception 'FAIL: «%» no ha movido basic_updated_at', v_cambio;
    end if;
  end loop;
  raise notice 'OK: los dos campos mueven la fecha básica (RF-802)';

  insert into public.images (catalog_id, thumbnail_path, derivative_path, shot_type)
  values (v_id, 'm/cartela', 'd/cartela', 'WALL_LABEL');
  raise notice 'OK: una fotografía puede ser de la cartela (RF-223, RF-401)';
end $$;

rollback;
