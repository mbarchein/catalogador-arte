-- ============================================================
-- Lo que se encontró al desmontar el enmarcado (RF-225).
--
-- Solo con la marca puesta: así, verificado y vacío significa «se miró y no había nada»,
-- que no es lo mismo que «no se ha mirado» (RF-205).
-- ============================================================

alter table public.artworks
  add column back_notes text not null default '',
  add constraint artworks_back_notes_need_their_mark check (back_notes = '' or back_verified);

comment on column public.artworks.back_notes is
  'Anotaciones encontradas en el reverso al desmontar el enmarcado (RF-225). Solo con back_verified; vacío es «no había nada».';

-- ── RF-802: las anotaciones son de fase 1 ───────────────────
--
-- Se leen con la obra delante. La definición es la de 20261228100000 con esa columna de más.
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
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
      old.framing_elements, old.framing_other, old.framing_type,
      old.wall_label, old.wall_label_notes, old.back_notes,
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
