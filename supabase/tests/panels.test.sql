-- Obras en varios paneles (RF-226): su forma, el marco en un solo sitio y sus fotografías.
\set ON_ERROR_STOP on
begin;

do $$
declare
  c_a    constant uuid := 'aa000000-0000-4000-8000-000000000001';
  c_b    constant uuid := 'aa000000-0000-4000-8000-000000000002';
  v_base constant jsonb := '{"height_cm": 50, "width_cm": 40.5, "notes": "",
    "framing_elements": [], "framing_other": "", "framing_type": "UNREVIEWED",
    "frame_conservation_status": "UNREVIEWED", "frame_conservation_notes": "",
    "back_verified": false, "back_notes": ""}';
  v_1    jsonb := v_base || jsonb_build_object('id', c_a);
  v_2    jsonb := v_base || jsonb_build_object('id', c_b);
  v_id   text;
  v_obra public.artworks;
  v_foto text;
  v_mal  jsonb;
begin
  insert into public.artworks (artist, framing_elements) values ('TEST', '{WOOD}')
  returning catalog_id into v_id;
  update public.artworks set basic_updated_at = '2020-01-01' where catalog_id = v_id;
  update public.artworks set panels = jsonb_build_array(v_1, v_2) where catalog_id = v_id
  returning * into v_obra;
  if v_obra.basic_updated_at = '2020-01-01'::timestamptz then
    raise exception 'FAIL: medir los paneles no mueve la fecha básica (RF-802)';
  end if;
  raise notice 'OK: un díptico con un solo marco, anotado en la obra (RF-226)';

  -- Con el marco en la obra, ninguno de estos entra.
  foreach v_mal in array array[
    jsonb_build_array(v_1),
    jsonb_build_array(v_1, v_1),
    jsonb_build_array(v_1, v_2 - 'id'),
    jsonb_build_array(v_1, v_2 - 'framing_elements'),
    jsonb_build_array(v_1, v_2 || '{"height_cm": 0}'),
    jsonb_build_array(v_1, v_2 || '{"framing_elements": ["WOOD"]}')
  ] loop
    begin
      update public.artworks set panels = v_mal where catalog_id = v_id;
      raise exception 'FAIL: se ha aceptado %', v_mal;
    exception when check_violation then null;
    end;
  end loop;

  begin
    update public.artworks set framed_separately = true where catalog_id = v_id;
    raise exception 'FAIL: la enmarcación está a la vez en la obra y en los paneles';
  exception when check_violation then null;
  end;
  raise notice 'OK: nunca un solo panel, ni a medias, ni el marco en dos sitios (RF-226)';

  update public.artworks
     set framed_separately = true, framing_elements = '{}',
         panels = jsonb_build_array(
           v_1 || '{"framing_elements": ["WOOD"], "frame_conservation_status": "GOOD"}',
           v_2 || '{"framing_elements": ["NO_FRAME"]}')
   where catalog_id = v_id;
  foreach v_mal in array array[
    '{"framing_elements": ["NO_FRAME", "WOOD"]}', '{"framing_other": "listón"}',
    '{"back_notes": "sello"}'
  ]::jsonb[] loop
    begin
      update public.artworks set panels = jsonb_build_array(v_1, v_2 || v_mal) where catalog_id = v_id;
      raise exception 'FAIL: se ha aceptado %', v_mal;
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'OK: un marco por panel, con las reglas de siempre (RF-222, RF-225, RF-226)';

  insert into public.images (catalog_id, thumbnail_path, derivative_path, shot_type, panel_id)
  values (v_id, 'm/panel', 'd/panel', 'BACK', c_b) returning image_id into v_foto;
  begin
    update public.images set panel_id = gen_random_uuid() where image_id = v_foto;
    raise exception 'FAIL: una fotografía apunta a un panel que no existe';
  exception when foreign_key_violation then null;
  end;
  update public.artworks set framed_separately = false, panels = '[]' where catalog_id = v_id;
  if (select panel_id is not null or not active from public.images where image_id = v_foto) then
    raise exception 'FAIL: al quitar el panel, su fotografía no ha pasado al conjunto';
  end if;
  raise notice 'OK: la fotografía es de un panel que existe, y no se pierde con él (RF-226)';
end $$;

rollback;
