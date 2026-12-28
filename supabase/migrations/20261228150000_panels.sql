-- ============================================================
-- Obras en varios paneles: díptico, tríptico, políptico (RF-226).
--
-- Una sola obra, con un solo código, cuyos paneles se miden por separado. Las obras que
-- forman conjunto pero tienen ficha propia no van aquí: se relacionan entre sí (RF-217).
--
-- Los paneles van en la fila de la obra, de izquierda a derecha, por lo mismo que las
-- valoraciones (RF-224): un solo guardado, las políticas de la obra y su historial.
--
-- El marco puede ser uno para todos o uno por panel (`framed_separately`). Cada panel
-- lleva los MISMOS campos de enmarcación que la obra (RF-219, RF-222, RF-225), y solo se
-- rellenan en uno de los dos sitios: en el otro quedan en su valor inicial, para que no
-- puedan contradecirse.
-- ============================================================

alter table public.artworks
  add column panels jsonb not null default '[]',
  add column framed_separately boolean not null default false,
  add constraint artworks_panels_more_than_one check (
    jsonb_typeof(panels) = 'array' and jsonb_array_length(panels) <> 1
  ),
  add constraint artworks_framed_separately_needs_panels check (
    not framed_separately or jsonb_array_length(panels) > 1
  ),
  add constraint artworks_framing_in_one_place check (
    not framed_separately
    or (framing_elements = '{}' and framing_other = '' and framing_type = 'UNREVIEWED'
        and frame_conservation_status = 'UNREVIEWED' and frame_conservation_notes = ''
        and not back_verified)
  );

comment on column public.artworks.panels is
  'Paneles de la obra de izquierda a derecha (RF-226), cada uno con id, medidas, nota y sus campos de enmarcación. Vacío si es de una pieza; nunca uno solo.';
comment on column public.artworks.framed_separately is
  'Cada panel tiene su propio marco (RF-226). Entonces la enmarcación está en los paneles y no en la obra.';

alter table public.images add column panel_id uuid;
comment on column public.images.panel_id is
  'Panel de la obra que enseña la fotografía (RF-226). Null si es del conjunto.';

-- Un disparador y no un CHECK: hay que recorrer la lista, y convertirla a los tipos del
-- esquema es lo que rechaza un elemento de enmarcación que no existe.
create function public.tg_artwork_panels_coherent()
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
    if coalesce(v.height_cm, 1) <= 0 or coalesce(v.width_cm, 1) <= 0 then
      raise exception 'Las medidas de un panel tienen que ser mayores que cero'
        using errcode = 'check_violation';
    end if;
    if not new.framed_separately
       and (v.framing_elements <> '{}' or v.framing_other <> '' or v.framing_type <> 'UNREVIEWED'
            or v.frame_conservation_status <> 'UNREVIEWED' or v.frame_conservation_notes <> ''
            or v.back_verified) then
      raise exception 'Con un solo marco, la enmarcación se anota en la obra y no en el panel'
        using errcode = 'check_violation';
    end if;
    -- Las mismas tres reglas que artworks impone a su propia enmarcación.
    if ('NO_FRAME' = any (v.framing_elements)
        and (cardinality(v.framing_elements) > 1 or v.framing_type <> 'UNREVIEWED'
             or v.frame_conservation_status <> 'UNREVIEWED'))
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

create trigger artwork_panels_coherent
  before insert or update of panels, framed_separately on public.artworks
  for each row execute function public.tg_artwork_panels_coherent();

-- La fotografía de un panel que se quita pasa a ser del conjunto: no se pierde.
create function public.tg_artwork_panels_release_images()
returns trigger language plpgsql
set search_path = public as $$
begin
  update public.images i
     set panel_id = null
   where i.catalog_id = new.catalog_id
     and i.panel_id is not null
     and not exists (
       select 1 from jsonb_array_elements(new.panels) p where (p->>'id')::uuid = i.panel_id
     );
  return null;
end $$;

create trigger artwork_panels_release_images
  after update of panels on public.artworks
  for each row when (old.panels is distinct from new.panels)
  execute function public.tg_artwork_panels_release_images();

create function public.tg_image_panel_exists()
returns trigger language plpgsql
set search_path = public as $$
begin
  if new.panel_id is not null and not exists (
    select 1 from public.artworks a, jsonb_array_elements(a.panels) p
     where a.catalog_id = new.catalog_id and (p->>'id')::uuid = new.panel_id
  ) then
    raise exception 'Ese panel ya no existe en la obra' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;

create trigger image_panel_exists
  before insert or update of panel_id on public.images
  for each row execute function public.tg_image_panel_exists();

revoke all on function public.tg_artwork_panels_coherent() from public, anon, authenticated;
revoke all on function public.tg_artwork_panels_release_images() from public, anon, authenticated;
revoke all on function public.tg_image_panel_exists() from public, anon, authenticated;

-- ── RF-802: los paneles son de fase 1 ───────────────────────
--
-- Se miden con la obra delante. La definición es la de 20261228140000 con esas dos
-- columnas de más.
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
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
      old.framing_elements, old.framing_other, old.framing_type,
      old.wall_label, old.wall_label_notes, old.back_notes,
      old.panels, old.framed_separately,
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
