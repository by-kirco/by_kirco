-- Casilla opcional de historias y reels. Solo añade la columna; las cartas ya guardadas quedan en false.
alter table cartas add column if not exists consiente_redes boolean not null default false;
