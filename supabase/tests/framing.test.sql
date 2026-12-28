-- La enmarcación de la obra (RF-222) y su efecto en la fecha básica (RF-802).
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
  if v_obra.framing_elements <> '{}' or v_obra.framing_type <> 'UNREVIEWED' then
    raise exception 'FAIL: la enmarcación no nace sin revisar';
  end if;

  foreach v_cambio in array array[
    $q$framing_elements = '{WOOD,GLASS,HARDBOARD,CHIPBOARD,OTHER}'$q$,
    $q$framing_other = 'metacrilato'$q$,
    $q$framing_type = 'PROFESSIONAL'$q$
  ] loop
    update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_id;
    execute format('update public.artworks set %s where catalog_id = %L', v_cambio, v_id);
    select * into v_obra from public.artworks where catalog_id = v_id;
    if v_obra.basic_updated_at is not distinct from '2020-01-01'::timestamptz then
      raise exception 'FAIL: «%» no ha movido basic_updated_at', v_cambio;
    end if;
  end loop;
  raise notice 'OK: varios elementos a la vez, y los tres campos mueven la fecha básica (RF-222)';

  foreach v_cambio in array array[
    $q$framing_elements = '{NO_FRAME,WOOD}', framing_other = '', framing_type = 'UNREVIEWED'$q$,
    $q$framing_elements = '{NO_FRAME}', framing_other = '', framing_type = 'PROFESSIONAL'$q$,
    $q$framing_elements = '{NO_FRAME}', framing_other = '', framing_type = 'UNREVIEWED',
       frame_conservation_status = 'GOOD'$q$,
    $q$framing_elements = '{WOOD}', framing_other = 'metacrilato'$q$,
    $q$framing_elements = array[null]::public.framing_element_value[], framing_other = ''$q$
  ] loop
    begin
      execute format('update public.artworks set %s where catalog_id = %L', v_cambio, v_id);
      raise exception 'FAIL: se ha aceptado «%»', v_cambio;
    exception when check_violation then null;
    end;
  end loop;

  update public.artworks
     set framing_elements = '{NO_FRAME}', framing_other = '', framing_type = 'UNREVIEWED'
   where catalog_id = v_id;
  raise notice 'OK: «sin marco» va solo y sin estado de conservación, y «otro» necesita su marca (RF-222)';
end $$;

rollback;
