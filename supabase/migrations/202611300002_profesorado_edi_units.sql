alter table public.curriculum_subjects
  drop constraint if exists curriculum_subjects_year_check;

alter table public.curriculum_subjects
  add constraint curriculum_subjects_year_check
  check (
    (subject_type = 'institutional' and subject_number is null
      and (year is null or year between 1 and 4))
    or
    (subject_type = 'subject' and year between 1 and 4
      and subject_number between 1 and 37)
  );

update public.curriculum_subjects
set content = btrim(
  regexp_replace(
    regexp_replace(content, '<[^>]*PARSED[^>]*>', '', 'gi'),
    'PARSED[[:space:]]+TEXT[[:space:]]+OF[[:space:]]+PAGE[^\r\n]*', '', 'gi'
  )
);

update public.curriculum_subjects
set name = 'Marco general del Espacio de Definición Institucional',
    content = content || E'\n\nImplementación institucional consultada (plan R. 855/11): la oferta publicada distribuye las 256 horas del E.D.I. en cuatro espacios de 64 horas, uno por año. En esta sección se muestran como unidades desplegables independientes. La propuesta concreta puede variar según la institución.',
    source_pages = source_pages || ' · Oferta institucional R. 855/11: https://cmsp-bue.infd.edu.ar/sitio/plan-de-estudios/'
where subject_type='institutional' and year is null
  and name <> 'Marco general del Espacio de Definición Institucional';

insert into public.curriculum_subjects
  (subject_number,year,position,name,training_field,hours,subject_type,content,correlatives,correlatives_note,source_pages)
select null, v.year,
  (select coalesce(max(s.position),0)+1 from public.curriculum_subjects s where s.year=v.year),
  v.name, 'Espacio de Definición Institucional', 64, 'institutional',
  v.content, 'Sin correlatividades específicas publicadas para este E.D.I.',
  v.note, v.sources
from (values
  (1,
   'Taller de Alfabetización Académica',
   'Este taller fortalece las prácticas de lectura, escritura y oralidad que se necesitan para estudiar en el nivel superior y participar de la cultura discursiva de la formación docente. Parte de los saberes y experiencias previas de los estudiantes y desarrolla herramientas para comprender, organizar, producir y comunicar conocimiento.',
   E'Contenidos de trabajo:\n• Lectura comprensiva, analítica y crítica de textos académicos y disciplinares.\n• Reconocimiento de géneros, propósitos, destinatarios y organización de los discursos.\n• Identificación de voces, fuentes, citas y referencias; relación entre afirmaciones, argumentos y evidencias.\n• Escritura como proceso: planificación, textualización, revisión y edición. Producción de resúmenes, síntesis, fichas, informes y trabajos académicos.\n• Oralidad académica: exposición, intercambio, debate y argumentación.\n• Uso de herramientas digitales para buscar, organizar y producir información.',
   'Síntesis orientativa basada en propuestas públicas de Alfabetización Académica para profesorados; no sustituye el programa anual de la cátedra.',
   'Plan institucional de Profesorado de Música R. 855/11 (64 h, 1.er año): https://cmsp-bue.infd.edu.ar/sitio/plan-de-estudios/ · Propuesta de Taller de Alfabetización Académica en Profesorado de Música: https://es.scribd.com/document/461649536/Organizacion-de-la-propuesta-del-Taller-de-Alfabetizacion-Academica'),
  (2,
   'Taller de Música Popular',
   'Espacio práctico de aproximación a las músicas populares y a sus contextos socioculturales. Propone escuchar, analizar, interpretar y producir repertorio popular, relacionando los recursos del lenguaje musical con los géneros, los modos de acompañamiento y las prácticas colectivas.',
   E'Contenidos de trabajo:\n• Características de la música popular y sus relaciones con las músicas folklóricas y académicas. Contextos históricos y culturales.\n• Géneros y repertorios regionales y nacionales; tango, milonga, folklore y ritmos rioplatenses.\n• Lenguaje musical aplicado: ritmo, métrica, compases, melodía, armonía, acordes y progresiones frecuentes.\n• Lectura de partituras, cifrado armónico y tablaturas.\n• Interpretación vocal e instrumental, acompañamiento, arreglos, improvisación y ensamble.\n• Organización de repertorios, ensayos, producción sonora básica y puesta en escena.',
   'Síntesis de contenidos orientativos contrastada con listas públicas de contenidos de Taller de Música Popular de conservatorios bonaerenses; el repertorio y la secuencia pueden variar por cátedra.',
   'Plan institucional de Profesorado de Música R. 855/11 (64 h, 2.º año): https://cmsp-bue.infd.edu.ar/sitio/plan-de-estudios/ · Lista de contenidos comunes del Taller de Música Popular, Conservatorio de Música Julián Aguirre: https://consmussanmiguel-bue.infd.edu.ar/sitio/wp-content/uploads/2026/01/LC-Taller-de-musica-popular.pdf'),
  (3,
   'Taller de Folklore (Danza)',
   'Taller de exploración del folklore argentino desde la relación entre música, ritmo y movimiento. La propuesta aborda las danzas y bailes populares como prácticas culturales situadas, integrando la experiencia corporal con la escucha, la percusión y la comprensión de sus contextos regionales.',
   E'Contenidos de trabajo:\n• Folklore y cultura popular: diversidad regional, contextos comunitarios y sentidos sociales de las danzas.\n• Reconocimiento del pulso, la métrica, las células rítmicas y las estructuras musicales que sostienen los bailes.\n• Práctica de bailes populares argentinos y exploración de sus pasos, figuras, desplazamientos y organización espacial.\n• Relación entre música, danza y percusión complementaria; coordinación individual, en pareja y grupal.\n• Conciencia corporal, expresividad, improvisación y composición de secuencias coreográficas sencillas.\n• Recursos didácticos para enseñar y adaptar experiencias de danza folklórica a distintos grupos y contextos educativos.',
   'Descripción orientativa con foco en danza, según la indicación institucional recibida. La oferta institucional consultada denomina el espacio del tercer año “Taller de Folklore Musical Argentino”; el desarrollo coreográfico se apoya en referencias públicas de EDI de folklore, bailes populares y danzas folklóricas.',
   'Plan institucional de Profesorado de Música R. 855/11 (64 h, 3.er año; publicado como Taller de Folklore Musical Argentino): https://cmsp-bue.infd.edu.ar/sitio/plan-de-estudios/ · EDI de folklore con percusión complementaria y danzas folklóricas: https://www.empa.edu.ar/áreas-/-docentes'),
  (4,
   'Taller de Teatro',
   'Espacio de exploración del lenguaje teatral y sus posibilidades de articulación con la música y la educación artística. Se orienta a desarrollar recursos expresivos, creativos y escénicos que puedan transformarse en propuestas lúdicas e interdisciplinarias para distintos niveles educativos.',
   E'Contenidos de trabajo:\n• Cuerpo, voz, gesto, espacio, tiempo, acción y presencia escénica.\n• Juego dramático, improvisación, creación de personajes y construcción de situaciones.\n• Relación entre teatro, música, ritmo, sonido, movimiento y otros lenguajes artísticos.\n• Exploración y selección de recursos, materiales y dispositivos para la creación escénica.\n• Diseño, ensayo y realización de escenas o producciones colectivas.\n• Elaboración de propuestas educativas, adaptación a grupos y contextos, y reflexión sobre la experiencia.',
   'Síntesis orientativa basada en propuestas públicas de EDI que articulan teatro y música desde una mirada escénica; no sustituye el programa anual de la cátedra.',
   'Plan institucional de Profesorado de Música R. 855/11 (64 h, 4.º año): https://cmsp-bue.infd.edu.ar/sitio/plan-de-estudios/ · Descripción pública de EDI teatro y música del Conservatorio de Música de Bahía Blanca: https://cbblanca-bue.infd.edu.ar/sitio/edi-de-la-carrera-prof-en-musica-or-educador-musical/')
) as v(year,name,content,note,sources)
where not exists (
  select 1 from public.curriculum_subjects s
  where s.subject_type='institutional' and s.year=v.year and s.name=v.name
);

notify pgrst, 'reload schema';
