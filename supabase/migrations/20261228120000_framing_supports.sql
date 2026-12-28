-- ============================================================
-- Dos elementos más de enmarcación (RF-222): soporte de tablex y de aglomerado.
--
-- El resto de la lista solo cambia de rótulo, que vive en el frontend. PLASTIC pasa a
-- leerse «Frontal metacrilato»: no se renombra porque el frontend anterior sigue
-- escribiéndolo mientras se despliega, y así lo ya anotado no se toca.
-- ============================================================

alter type public.framing_element_value add value if not exists 'HARDBOARD' before 'SCREW_EYE';
alter type public.framing_element_value add value if not exists 'CHIPBOARD' before 'SCREW_EYE';
