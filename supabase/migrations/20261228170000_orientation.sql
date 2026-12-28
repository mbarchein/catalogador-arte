-- ============================================================
-- La orientación de la obra: determinada o sin revisar (RF-228).
--
-- En una obra abstracta no siempre se sabe cuál es el lado de arriba, y de eso depende
-- cuál de las dos medidas es el alto. Falso es «sin revisar», no «no tiene».
--
-- Como las demás marcas de verificación, no mueve la fecha básica (RF-802).
-- ============================================================

alter table public.artworks
  add column orientation_determined boolean not null default false;

comment on column public.artworks.orientation_determined is
  'Se sabe cuál es el lado de arriba (RF-228). Falso es «sin revisar».';
