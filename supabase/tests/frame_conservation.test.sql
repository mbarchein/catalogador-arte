-- La conservación de la obra y la de su enmarcado (RF-219), y su efecto en la fecha
-- básica (RF-802).
\set ON_ERROR_STOP on
begin;

-- ── RF-219, RF-205: del marco no se deduce nada ─────────────
do $$
declare
  v_obra public.artworks;
begin
  insert into public.artworks (artist, conservation_status)
  values ('TEST', 'NEEDS_RESTORATION') returning * into v_obra;

  if v_obra.frame_conservation_status <> 'UNREVIEWED' then
    raise exception 'FAIL: el enmarcado nace como «%» y no «sin revisar»', v_obra.frame_conservation_status;
  end if;
  if v_obra.conservation_notes <> '' or v_obra.frame_conservation_notes <> '' then
    raise exception 'FAIL: las observaciones no nacen vacías';
  end if;
  raise notice 'OK: el enmarcado nace sin revisar, diga lo que diga la obra';
end $$;

-- ── RF-219: son dos datos, y RF-802: los tres nuevos son de fase 1 ──
do $$
declare
  v_id     text;
  v_obra   public.artworks;
  v_cambio text;
begin
  insert into public.artworks (artist, conservation_status)
  values ('TEST', 'GOOD') returning catalog_id into v_id;

  foreach v_cambio in array array[
    $q$frame_conservation_status = 'NEEDS_URGENT_RESTORATION'$q$,
    $q$frame_conservation_notes = 'cristal roto'$q$,
    $q$conservation_notes = 'craquelado en el ángulo superior'$q$
  ] loop
    update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_id;
    execute format('update public.artworks set %s where catalog_id = %L', v_cambio, v_id);
    select * into v_obra from public.artworks where catalog_id = v_id;
    if v_obra.basic_updated_at is not distinct from '2020-01-01'::timestamptz then
      raise exception 'FAIL: «%» no ha movido basic_updated_at', v_cambio;
    end if;
  end loop;

  if v_obra.conservation_status <> 'GOOD' then
    raise exception 'FAIL: cambiar el enmarcado ha cambiado el estado de la obra';
  end if;
  raise notice 'OK: el enmarcado no toca la obra, y los tres campos mueven la fecha básica';
end $$;

rollback;
