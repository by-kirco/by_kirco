-- NO EJECUTAR sin OK de Sara. Ejecutar en Supabase → SQL Editor.
-- Si alguna comprobación devuelve filas, hay duplicados: no crees los índices hasta resolverlos.
-- Este archivo no se ha ejecutado. El código funciona igual con o sin estos índices.

-- recibe_carta_id repetido (debe devolver 0 filas)
select recibe_carta_id, count(*)
from cartas
where recibe_carta_id is not null
group by recibe_carta_id
having count(*) > 1;

-- recibe_reserva_id repetido (debe devolver 0 filas)
select recibe_reserva_id, count(*)
from cartas
where recibe_reserva_id is not null
group by recibe_reserva_id
having count(*) > 1;

-- usada_en_carta_id repetido (debe devolver 0 filas)
select usada_en_carta_id, count(*)
from cartas_reserva
where usada_en_carta_id is not null
group by usada_en_carta_id
having count(*) > 1;

create unique index if not exists cartas_recibe_carta_id_unico
  on cartas (recibe_carta_id)
  where recibe_carta_id is not null;

create unique index if not exists cartas_recibe_reserva_id_unico
  on cartas (recibe_reserva_id)
  where recibe_reserva_id is not null;

create unique index if not exists cartas_reserva_usada_en_unico
  on cartas_reserva (usada_en_carta_id)
  where usada_en_carta_id is not null;
