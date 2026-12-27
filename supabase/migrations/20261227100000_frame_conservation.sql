-- ============================================================
-- La conservación, partida en dos: la obra y su enmarcado (RF-219).
--
-- Un marco roto sobre un óleo intacto y un óleo craquelado en un marco nuevo se
-- anotaban con el mismo valor, y quien leía «Requiere restauración» no sabía a quién
-- llamar. Son dos estados independientes, con la misma lista de valores, y cada uno
-- con sus observaciones.
--
-- `conservation_status` NO se renombra: siempre ha sido el estado de la obra y lo
-- sigue siendo, y renombrar una columna en uso exige dos despliegues. Todo lo de aquí
-- es aditivo, así que el frontend viejo convive con este esquema.
-- ============================================================

alter table public.artworks
  add column conservation_notes text not null default '',
  -- «Sin revisar» y no una deducción del estado de la obra: del marco no se había
  -- preguntado nunca, y copiar el valor sería inventar el dato (RF-205).
  add column frame_conservation_status public.conservation_status_value
    not null default 'UNREVIEWED',
  add column frame_conservation_notes text not null default '';

comment on column public.artworks.conservation_status is
  'Estado de conservación de la obra, sin su enmarcado (RF-219).';
comment on column public.artworks.conservation_notes is
  'Observaciones sobre la conservación de la obra (RF-219). Vacío si no hay nada que anotar.';
comment on column public.artworks.frame_conservation_status is
  'Estado de conservación del enmarcado, con los mismos valores que el de la obra (RF-219).';
comment on column public.artworks.frame_conservation_notes is
  'Observaciones sobre la conservación del enmarcado (RF-219). Vacío si no hay nada que anotar.';

-- ── RF-802: los tres campos nuevos son de fase 1 ────────────
--
-- Se anotan con la obra delante, así que mueven la fecha básica igual que el estado que
-- ya la movía. La definición es la de 20260801160000 con esas tres columnas de más;
-- `set search_path` se repite porque `create or replace` sustituye también la
-- configuración de la función.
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
      new.physical_place_id)
     is distinct from
     (old.artwork_type_id, old.technique, old.support, old.height_cm, old.width_cm,
      old.depth_cm, old.signed, old.signature_description, old.dated_on_artwork,
      old.conservation_status, old.conservation_notes,
      old.frame_conservation_status, old.frame_conservation_notes,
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
