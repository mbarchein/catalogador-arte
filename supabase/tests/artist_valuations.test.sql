-- Las valoraciones económicas del artista (RF-224): su forma, su historial y quién las escribe.
\set ON_ERROR_STOP on
begin;

do $$
declare
  v_id    text;
  v_malo  text;
  v_antes text;
begin
  insert into public.artworks (artist) values ('TEST') returning catalog_id into v_id;
  if (select artist_valuations from public.artworks where catalog_id = v_id) <> '[]' then
    raise exception 'FAIL: la lista no nace vacía';
  end if;

  update public.artworks
     set artist_valuations = '[{"amount": 150000, "currency": "ESP", "year": 1985},
                               {"amount": 4500.5, "currency": "EUR", "year": null}]'
   where catalog_id = v_id;
  raise notice 'OK: varias valoraciones, en pesetas y en euros, con año o sin él (RF-224)';

  foreach v_malo in array array[
    '{}', 'null', '[1]', '[[{"amount": 1, "currency": "EUR", "year": null}]]',
    '[{"currency": "EUR", "year": 1985}]',
    '[{"amount": 0, "currency": "EUR", "year": 1985}]',
    '[{"amount": "10", "currency": "EUR", "year": 1985}]',
    '[{"amount": 10, "currency": "USD", "year": 1985}]',
    '[{"amount": 10, "currency": 5, "year": 1985}]',
    '[{"amount": 10, "year": 1985}]',
    '[{"amount": 10, "currency": "EUR"}]',
    '[{"amount": 10, "currency": "EUR", "year": "1985"}]',
    '[{"amount": 10, "currency": "EUR", "year": 1985.5}]',
    '[{"amount": 10, "currency": "EUR", "year": 85}]',
    '[{"amount": 10, "currency": "EUR", "year": 1985}, {"amount": -1, "currency": "EUR", "year": 1985}]'
  ] loop
    begin
      update public.artworks set artist_valuations = v_malo::jsonb where catalog_id = v_id;
      raise exception 'FAIL: se ha aceptado %', v_malo;
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'OK: lo que no es una valoración se rechaza (RF-224)';

  update public.artworks set artist_valuations = '[]' where catalog_id = v_id;
  select old_value into v_antes from public.change_log
   where row_key = v_id and column_name = 'artist_valuations'
   order by id desc limit 1;
  if v_antes is null or v_antes not like '%150000%' then
    raise exception 'FAIL: quitar una valoración no deja rastro en el historial: %', v_antes;
  end if;
  raise notice 'OK: lo quitado queda en el historial (RF-1502)';
end $$;

rollback;
