-- ============================================================
-- Exposiciones de fecha desconocida (RF-221, revisa RF-502).
--
-- `exhibitions_dated` exigía al menos un año, y una muestra documentada por una etiqueta
-- en el dorso de un cuadro no podía entrar en el catálogo sin inventárselo. Ahora entra
-- diciéndolo. Lo que sigue sin admitirse es callar: sin año, sin apertura y sin la marca
-- no se sabe si nadie lo miró o si no hay forma de saberlo.
--
-- `date_note` sí puede acompañarla, al contrario que en las obras (RF-220): allí la nota
-- sustituye a la fecha y aquí se imprime detrás.
-- ============================================================

alter table public.exhibitions
  add column unknown_date boolean not null default false;

comment on column public.exhibitions.unknown_date is
  'La fecha se ha investigado y no se puede determinar (RF-221). Excluye el año, la apertura y el cierre.';

alter table public.exhibitions
  drop constraint exhibitions_dated,
  add constraint exhibitions_dated check (
    year is not null or start_date is not null or unknown_date
  ),
  add constraint exhibitions_unknown_date_stands_alone check (
    not unknown_date
    or (year is null and start_date is null and end_date is null)
  );
