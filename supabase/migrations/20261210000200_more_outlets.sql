-- Mas medios chilenos (estimacion inicial, abierta a revision). Centro = cobertura generalista / neutral.
insert into public.outlets (nombre, dominio, propietario, tipo_propiedad, linea_editorial_declarada, espectro, espectro_senales) values
('La Segunda', 'lasegunda.com', 'Grupo El Mercurio (familia Edwards)', 'familia/individuo', null, 1,
 '[{"tipo":"propiedad","detalle":"Parte del Grupo El Mercurio","fuente":"Informacion publica corporativa"}]'),
('Radio Agricultura', 'radioagricultura.cl', 'Sociedad Nacional de Agricultura', 'otro', null, 1.5,
 '[{"tipo":"propiedad","detalle":"Vinculada al gremio agricola SNA","fuente":"Informacion publica corporativa"},{"tipo":"estimacion","detalle":"Linea editorial conservadora","fuente":"Estimacion inicial del equipo"}]'),
('Pauta', 'pauta.cl', null, 'otro', null, 0.5,
 '[{"tipo":"estimacion","detalle":"Enfoque economico-politico generalista","fuente":"Estimacion inicial del equipo"}]'),
('Canal 9 Bio-Bio TV', 'canal9.cl', 'Grupo Bio-Bio', 'familia/individuo', null, 0,
 '[{"tipo":"propiedad","detalle":"Parte del grupo Bio-Bio Comunicaciones","fuente":"Informacion publica corporativa"},{"tipo":"estimacion","detalle":"Cobertura generalista (neutral)","fuente":"Estimacion inicial del equipo"}]'),
('El Dinamo', 'eldinamo.cl', null, 'otro', null, 0,
 '[{"tipo":"estimacion","detalle":"Cobertura generalista (neutral)","fuente":"Estimacion inicial del equipo"}]'),
('Chilevision', 'chilevision.cl', null, 'conglomerado', null, 0,
 '[{"tipo":"estimacion","detalle":"Television generalista (neutral)","fuente":"Estimacion inicial del equipo"}]'),
('Publimetro', 'publimetro.cl', null, 'conglomerado', null, 0,
 '[{"tipo":"estimacion","detalle":"Diario gratuito generalista (neutral)","fuente":"Estimacion inicial del equipo"}]'),
('SoyChile', 'soychile.cl', null, 'otro', null, 0,
 '[{"tipo":"estimacion","detalle":"Red de diarios regionales generalista","fuente":"Estimacion inicial del equipo"}]'),
('Cambio21', 'cambio21.cl', null, 'independiente', null, -1,
 '[{"tipo":"estimacion","detalle":"Linea editorial progresista","fuente":"Estimacion inicial del equipo"}]'),
('Resumen', 'resumen.cl', null, 'independiente', null, -2,
 '[{"tipo":"estimacion","detalle":"Medio de izquierda","fuente":"Estimacion inicial del equipo"}]')
on conflict (dominio) do update set
  nombre = excluded.nombre, propietario = excluded.propietario, tipo_propiedad = excluded.tipo_propiedad,
  espectro = excluded.espectro, espectro_senales = excluded.espectro_senales
  where public.outlets.espectro is null;
