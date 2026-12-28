-- ============================================================
-- Las valoraciones económicas que el artista hizo de la obra (RF-224).
--
-- No es el precio que ADR-011 dejó fuera de `artworks`: aquello sería el catálogo
-- afirmando cuánto vale la obra. Esto es un hecho fechado y atribuido —«en 1985 el
-- artista la valoró en 150.000 pesetas»— y puede haber varios.
--
-- Una lista en la fila y no una tabla aparte: se escribe con el resto de la ficha, en un
-- solo guardado; hereda las políticas de la obra; y quitar una valoración deja la lista
-- anterior en `change_log`, con quién y cuándo (RF-1502).
--
-- Cada elemento es {"amount": 150000, "currency": "ESP", "year": 1985}. Las monedas son
-- códigos ISO 4217: ESP es la peseta. `year` va siempre, y es null cuando no se sabe.
-- ============================================================

alter table public.artworks
  add column artist_valuations jsonb not null default '[]',
  -- Los `type()` no sobran: comparar tipos distintos da «desconocido», y un filtro que
  -- da «desconocido» no encuentra nada que rechazar.
  add constraint artworks_artist_valuations_shape check (
    jsonb_typeof(artist_valuations) = 'array'
    -- En estricto y aparte: el modo laxo desenvuelve una lista metida en otra y la da por buena.
    and not artist_valuations @? 'strict $[*] ? (@.type() != "object")'
    and not artist_valuations @? '$[*] ? (!(
      @.amount.type() == "number" && @.amount > 0
      && @.currency.type() == "string" && (@.currency == "EUR" || @.currency == "ESP")
      && (@.year.type() == "null"
          || (@.year.type() == "number" && @.year >= 1000 && @.year <= 2100
              && @.year.floor() == @.year))
    ))'
  );

comment on column public.artworks.artist_valuations is
  'Valoraciones económicas de la obra hechas por el artista (RF-224): lista de {amount, currency: EUR|ESP, year|null}. No es un precio de venta (ADR-011).';
