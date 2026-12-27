-- ============================================================
-- Fecha desconocida (RF-220, amplía ADR-004).
--
-- Una obra sin año decía una sola cosa —«Sin fecha»— y eran dos: que nadie la ha
-- investigado todavía, y que se investigó y no se puede determinar. Es la distinción
-- entre «sin revisar» y dato investigado sin resultado que el resto de la ficha ya hace.
--
-- No es `unconfirmed_date`: «[?]» duda de un año que está escrito, y aquí no hay año.
-- ============================================================

alter table public.artworks
  add column unknown_date boolean not null default false;

comment on column public.artworks.unknown_date is
  'La fecha se ha investigado y no se puede determinar (RF-220). Sin año, sin nota y sin las otras dos marcas. Falso y sin año es una obra pendiente de fechar.';

alter table public.artworks
  -- O se conoce algo de la fecha o no se conoce nada. Las otras dos marcas no hacen falta
  -- aquí: ya exigen un año.
  add constraint artworks_unknown_date_stands_alone check (
    not unknown_date
    or (start_year is null and end_year is null and date_note = '')
  );

-- El texto publicable lo sigue componiendo la base. Se cambia la expresión en vez de
-- recrear la columna: así no se pierden ni su sitio ni su comentario.
alter table public.artworks
  alter column execution_date set expression as (
    case
      when date_note <> '' then date_note
      when unknown_date then 'Fecha desconocida'
      when start_year is null then ''
      else (case when approximate_date then 'c. ' else '' end)
           || start_year::text
           || coalesce('-' || end_year::text, '')
           || (case when unconfirmed_date then ' [?]' else '' end)
    end
  );
