-- ============================================================
-- La cartela de la obra (RF-223): si la tiene y qué se observa en ella.
--
-- Es una marca y no una lista de tres estados porque así se ha pedido: sin marcar no
-- afirma que la obra no tenga cartela, y la ficha lo lee como «No consta» (RF-205).
--
-- La toma de tipo «Cartela» va aquí porque es la misma cosa, fotografiada.
-- ============================================================

alter type public.shot_type_value add value if not exists 'WALL_LABEL' before 'OTHER';

alter table public.artworks
  add column wall_label boolean not null default false,
  add column wall_label_notes text not null default '',
  add constraint artworks_wall_label_notes_need_their_mark check (
    wall_label_notes = '' or wall_label
  );

comment on column public.artworks.wall_label is
  'La obra tiene cartela (RF-223). Sin marcar es «no consta», no «no tiene».';
comment on column public.artworks.wall_label_notes is
  'Observaciones sobre la cartela (RF-223). Solo con la marca puesta.';

-- ── RF-802: los dos campos son de fase 1 ────────────────────
--
-- Se anotan con la obra delante. La definición es la de 20261227130000 con esas dos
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
      new.wall_label, new.wall_label_notes,
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
      old.framing_elements, old.framing_other, old.framing_type,
      old.wall_label, old.wall_label_notes,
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
