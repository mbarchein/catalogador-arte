-- ============================================================
-- «Reverso verificado físicamente» (RF-225).
--
-- Una obra enmarcada se ha desmontado para mirar su reverso. Es una marca del proceso,
-- hermana de `measurements_verified`, y como ella no mueve la fecha básica: lo que se
-- encuentre al desmontar se anota en sus campos, y esos sí la mueven (RF-802).
-- ============================================================

alter table public.artworks
  add column back_verified boolean not null default false;

comment on column public.artworks.back_verified is
  'La obra enmarcada se ha desmontado para obtener anotaciones adicionales del reverso (RF-225).';
