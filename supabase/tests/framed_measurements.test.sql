-- Las medidas de la obra incluyendo el marco (RF-227).
\set ON_ERROR_STOP on
begin;

do $$
declare
  v_id   text;
  v_obra public.artworks;
  v_mal  text;
  c_a    constant uuid := 'aa000000-0000-4000-8000-000000000001';
  c_b    constant uuid := 'aa000000-0000-4000-8000-000000000002';
  v_base constant jsonb := '{"height_cm": 50, "width_cm": 40, "notes": "",
    "framing_elements": ["WOOD"], "framing_other": "", "framing_type": "UNREVIEWED",
    "frame_conservation_status": "UNREVIEWED", "frame_conservation_notes": "",
    "back_verified": false, "back_notes": "", "framed_height_cm": 60, "framed_width_cm": 50}';
begin
  insert into public.artworks (artist, height_cm, width_cm, framing_elements)
  values ('TEST', 50, 40, '{WOOD}') returning catalog_id into v_id;
  update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_id;
  update public.artworks set framed_height_cm = 60, framed_width_cm = 50.5 where catalog_id = v_id
  returning * into v_obra;
  if v_obra.height_cm <> 50 or v_obra.basic_updated_at = '2020-01-01'::timestamptz then
    raise exception 'FAIL: medir con marco cambia la obra, o no mueve la fecha básica';
  end if;
  raise notice 'OK: las dos medidas conviven y mueven la fecha básica (RF-227, RF-802)';

  foreach v_mal in array array[
    $q$framed_width_cm = 0$q$,
    $q$framing_elements = '{NO_FRAME}'$q$
  ] loop
    begin
      execute format('update public.artworks set %s where catalog_id = %L', v_mal, v_id);
      raise exception 'FAIL: se ha aceptado «%»', v_mal;
    exception when check_violation then null;
    end;
  end loop;

  update public.artworks
     set framed_height_cm = null, framed_width_cm = null, framing_elements = '{}',
         framed_separately = true,
         panels = jsonb_build_array(v_base || jsonb_build_object('id', c_a),
                                    v_base || jsonb_build_object('id', c_b))
   where catalog_id = v_id;
  begin
    update public.artworks set framed_height_cm = 60 where catalog_id = v_id;
    raise exception 'FAIL: medida con marco en la obra y en sus paneles a la vez';
  exception when check_violation then null;
  end;
  begin
    update public.artworks
       set panels = jsonb_build_array(v_base || jsonb_build_object('id', c_a),
             v_base || jsonb_build_object('id', c_b) || '{"framing_elements": ["NO_FRAME"]}')
     where catalog_id = v_id;
    raise exception 'FAIL: un panel sin marco tiene medidas con marco';
  exception when check_violation then null;
  end;
  raise notice 'OK: sin marco no hay medidas con marco, tampoco en un panel (RF-226, RF-227)';
end $$;

rollback;
