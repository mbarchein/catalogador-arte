-- ============================================================
-- Las medidas de la obra incluyendo el marco (RF-227).
--
-- Son otro dato y no una corrección del que había: alto, ancho y profundidad son de la
-- obra, y estas del conjunto que se cuelga. Una obra sin marco no las tiene.
--
-- Hasta hoy las obras enmarcadas se midieron con el marco puesto, porque no había otro
-- sitio donde anotarlo. Aquí se mueven a su columna, y las de la obra quedan sin medir.
-- ============================================================

alter table public.artworks
  add column framed_height_cm numeric(8,2),
  add column framed_width_cm numeric(8,2),
  add column framed_depth_cm numeric(8,2),
  add constraint artworks_positive_framed_measurements check (
    coalesce(framed_height_cm, 1) > 0 and coalesce(framed_width_cm, 1) > 0
    and coalesce(framed_depth_cm, 1) > 0
  ),
  add constraint artworks_framed_measurements_need_frame check (
    num_nonnulls(framed_height_cm, framed_width_cm, framed_depth_cm) = 0
    or (not framed_separately and not 'NO_FRAME' = any (framing_elements))
  );

comment on column public.artworks.framed_height_cm is
  'Alto de la obra incluyendo el marco (RF-227). Con un marco por panel, está en cada panel.';
comment on column public.artworks.framed_width_cm is
  'Ancho de la obra incluyendo el marco (RF-227).';
comment on column public.artworks.framed_depth_cm is
  'Profundidad de la obra incluyendo el marco (RF-227).';

-- Solo las que tienen un marco anotado. En las que están sin revisar no se sabe, y muchas
-- llevan medidas tomadas de un catálogo: moverlas sería inventar el dato (RF-205).
--
-- Sin el disparador de auditoría, porque nadie ha vuelto a mirar la obra (RF-802). El
-- historial sí lo anota, sin autor, que es como se lee lo que hace una migración.
alter table public.artworks disable trigger artwork_audit_trail;

update public.artworks
   set framed_height_cm = height_cm, framed_width_cm = width_cm, framed_depth_cm = depth_cm,
       height_cm = null, width_cm = null, depth_cm = null
 where not framed_separately
   and not 'NO_FRAME' = any (framing_elements)
   and (framing_elements <> '{}' or frame_conservation_status <> 'UNREVIEWED')
   and num_nonnulls(height_cm, width_cm, depth_cm) > 0;

alter table public.artworks enable trigger artwork_audit_trail;

-- ── Los paneles con marco propio también se miden con él ────
--
-- La definición es la de 20261228150000 con las dos medidas de más.
create or replace function public.tg_artwork_panels_coherent()
returns trigger language plpgsql
set search_path = public as $$
declare
  v record;
begin
  -- De esto se ocupa artworks_panels_more_than_one, que corre después.
  if jsonb_typeof(new.panels) is distinct from 'array' then
    return new;
  end if;

  for v in
    select * from jsonb_to_recordset(new.panels) as p(
      id uuid, height_cm numeric, width_cm numeric, notes text,
      framed_height_cm numeric, framed_width_cm numeric,
      framing_elements framing_element_value[], framing_other text,
      framing_type framing_type_value, frame_conservation_status conservation_status_value,
      frame_conservation_notes text, back_verified boolean, back_notes text)
  loop
    if num_nulls(v.id, v.notes, v.framing_elements, v.framing_other, v.framing_type,
                 v.frame_conservation_status, v.frame_conservation_notes,
                 v.back_verified, v.back_notes) > 0
       or array_position(v.framing_elements, null) is not null then
      raise exception 'A un panel le faltan datos' using errcode = 'check_violation';
    end if;
    if least(v.height_cm, v.width_cm, v.framed_height_cm, v.framed_width_cm) <= 0 then
      raise exception 'Las medidas de un panel tienen que ser mayores que cero'
        using errcode = 'check_violation';
    end if;
    if not new.framed_separately
       and (v.framing_elements <> '{}' or v.framing_other <> '' or v.framing_type <> 'UNREVIEWED'
            or v.frame_conservation_status <> 'UNREVIEWED' or v.frame_conservation_notes <> ''
            or v.back_verified or num_nonnulls(v.framed_height_cm, v.framed_width_cm) > 0) then
      raise exception 'Con un solo marco, la enmarcación se anota en la obra y no en el panel'
        using errcode = 'check_violation';
    end if;
    -- Las mismas tres reglas que artworks impone a su propia enmarcación.
    if ('NO_FRAME' = any (v.framing_elements)
        and (cardinality(v.framing_elements) > 1 or v.framing_type <> 'UNREVIEWED'
             or v.frame_conservation_status <> 'UNREVIEWED'
             or num_nonnulls(v.framed_height_cm, v.framed_width_cm) > 0))
       or (v.framing_other <> '' and not 'OTHER' = any (v.framing_elements))
       or (v.back_notes <> '' and not v.back_verified) then
      raise exception 'La enmarcación de un panel se contradice' using errcode = 'check_violation';
    end if;
  end loop;

  if (select count(*) <> count(distinct p->>'id') from jsonb_array_elements(new.panels) p) then
    raise exception 'Hay dos paneles con el mismo identificador' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ── RF-802: se miden con la obra delante ────────────────────
--
-- La definición es la de 20261228150000 con esas tres columnas de más.
create or replace function public.tg_artwork_audit_trail()
returns trigger language plpgsql
set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();

  -- RF-802: basic_updated_at only moves when a phase-1 field changes, i.e. one
  -- that requires standing in front of the artwork. It records when the piece
  -- was last physically examined — a datum that would be lost if any fix to a
  -- bibliographic note refreshed it.
  if (new.artwork_type_id, new.technique, new.support, new.height_cm, new.width_cm,
      new.depth_cm, new.signed, new.signature_description, new.dated_on_artwork,
      new.conservation_status, new.conservation_notes,
      new.frame_conservation_status, new.frame_conservation_notes,
      new.framing_elements, new.framing_other, new.framing_type,
      new.wall_label, new.wall_label_notes, new.back_notes,
      new.panels, new.framed_separately,
      new.framed_height_cm, new.framed_width_cm, new.framed_depth_cm,
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
      old.framing_elements, old.framing_other, old.framing_type,
      old.wall_label, old.wall_label_notes, old.back_notes,
      old.panels, old.framed_separately,
      old.framed_height_cm, old.framed_width_cm, old.framed_depth_cm,
      old.physical_place_id)
  then
    new.basic_updated_at := now();
  end if;

  -- Stamp who and when on every trash transition, without trusting the client
  -- to send it.
  if new.active = false and old.active = true then
    new.deactivated_at := now();
    new.deactivated_by := auth.uid();
  elsif new.active = true and old.active = false then
    new.restored_at := now();
    new.restored_by := auth.uid();
  end if;

  return new;
end $$;
