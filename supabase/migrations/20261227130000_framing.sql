-- ============================================================
-- La enmarcación de la obra (RF-222): de qué se compone y quién la hizo.
--
-- La lista vacía es «sin revisar», y «sin marco» es un valor: que una obra no tenga marco
-- es un dato que alguien ha comprobado (RF-205). Por eso va solo.
--
-- La conservación del enmarcado (RF-219) también ofrece «Sin marco», y es ESTE valor: no
-- se guarda dos veces, para que no puedan contradecirse. Con él, el estado del enmarcado
-- queda en UNREVIEWED y quien lo muestre tiene que mirar antes la lista.
-- ============================================================

create type public.framing_element_value as enum (
  'NO_FRAME', 'WOOD', 'ALUMINIUM', 'PLASTIC', 'GLASS', 'MOUNT', 'STRETCHER', 'SCREW_EYE', 'OTHER'
);
create type public.framing_type_value as enum ('PROFESSIONAL', 'NON_PROFESSIONAL', 'UNREVIEWED');

alter table public.artworks
  add column framing_elements public.framing_element_value[] not null default '{}',
  add column framing_other text not null default '',
  add column framing_type public.framing_type_value not null default 'UNREVIEWED',
  add constraint artworks_framing_elements_without_nulls check (
    array_position(framing_elements, null) is null
  ),
  add constraint artworks_no_frame_stands_alone check (
    not ('NO_FRAME' = any (framing_elements))
    or (cardinality(framing_elements) = 1
        and framing_type = 'UNREVIEWED'
        and frame_conservation_status = 'UNREVIEWED')
  ),
  add constraint artworks_framing_other_needs_its_mark check (
    framing_other = '' or 'OTHER' = any (framing_elements)
  );

comment on column public.artworks.framing_elements is
  'De qué se compone la enmarcación (RF-222). Vacío es «sin revisar»; NO_FRAME va solo.';
comment on column public.artworks.framing_other is
  'Qué es el elemento «Otro» de la enmarcación (RF-222). Solo con OTHER en la lista.';
comment on column public.artworks.framing_type is
  'Si la enmarcación es profesional (RF-222). «Sin revisar» cuando la obra no tiene marco.';

-- ── RF-802: los tres campos son de fase 1 ───────────────────
--
-- Se anotan con la obra delante. La definición es la de 20261227100000 con esas tres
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
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
      old.framing_elements, old.framing_other, old.framing_type,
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
