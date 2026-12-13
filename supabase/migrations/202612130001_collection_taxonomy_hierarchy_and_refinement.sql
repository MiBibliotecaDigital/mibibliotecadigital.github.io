-- Taxonomía jerárquica: áreas de navegación y colecciones específicas.
-- Aplicada en producción mediante Supabase MCP el 2026-12-13.

alter table public.collections add column if not exists parent_id uuid;
do $$
begin
 if not exists (select 1 from pg_constraint where conname='collections_parent_id_fkey' and conrelid='public.collections'::regclass) then
  alter table public.collections add constraint collections_parent_id_fkey foreign key (parent_id) references public.collections(id) on delete restrict;
 end if;
 if not exists (select 1 from pg_constraint where conname='collections_parent_not_self' and conrelid='public.collections'::regclass) then
  alter table public.collections add constraint collections_parent_not_self check (parent_id is null or parent_id <> id);
 end if;
end $$;
create index if not exists collections_parent_id_idx on public.collections(parent_id);

insert into public.collections (name,slug,description) values
('Guitarra y cuerdas pulsadas','area-guitarra','Métodos, estudios, repertorio y series para guitarra, charango, ukelele y otros instrumentos de cuerda pulsada.'),
('Piano, órgano y teclados','area-teclados','Métodos, repertorio y álbumes para piano, órgano electrónico y otros teclados.'),
('Canto, voz y coro','area-voz-coro','Repertorio vocal, canciones, técnica de canto, himnos y obras corales.'),
('Vientos y aerófonos','area-vientos','Métodos y repertorio para flautas, clarinetes, saxofones, metales, armónica y aerófonos de lengüeta.'),
('Cuerdas frotadas y bajos','area-cuerdas-bajos','Métodos y estudios para violín y otros instrumentos de cuerda frotada, además de bajo eléctrico.'),
('Percusión y batería','area-percusion','Métodos, técnica, estudios y repertorio de percusión y batería.'),
('Tango y música rioplatense','area-tango','Tangos, milongas, valses, arreglos, transcripciones y materiales sobre el repertorio rioplatense.'),
('Folklore y tradición argentina','area-folklore','Repertorio folklórico argentino, transcripciones, colecciones editoriales y tradiciones populares.'),
('Música popular y jazz','area-popular-jazz','Cancioneros y repertorio popular, rock, jazz y músicas populares de distintas procedencias.'),
('Música clásica y repertorio','area-clasica','Repertorio de tradición académica y obras de compositores clásicos y contemporáneos.'),
('Cámara y orquestación','area-camara','Música de cámara, conjuntos instrumentales, cuartetos, orquesta e instrumentación.'),
('Teoría, armonía y lenguaje musical','area-teoria','Teoría, armonía, contrapunto, análisis, solfeo, lectura y formación del lenguaje musical.'),
('Educación y pedagogía musical','area-educacion','Didáctica, enseñanza, formación docente, recursos escolares, infancia e inclusión en música.'),
('Historia y musicología','area-historia','Historia, investigación, pensamiento, crítica y estudios sobre la música y sus contextos.'),
('Fichas en revisión','area-revision','Registros bibliográficos cuya identidad o correspondencia con el archivo requiere verificación.')
on conflict (slug) do update set name=excluded.name,description=excluded.description;

update public.collections set name='Métodos para guitarra',slug='metodos-para-guitarra',description='Métodos, técnica, ejercicios y estudios de guitarra identificados por instrumento.' where slug='otros-metodos-estudios-instrumentales';
update public.collections set name='Didáctica, docencia e investigación musical',slug='didactica-docencia-investigacion-musical',description='Didáctica musical, enseñanza, formación docente e investigación sobre educación musical.' where slug='educacion-musical-pedagogia';

insert into public.collections (name,slug,description) values
('Métodos de piano y teclados','metodos-piano-teclados','Métodos, técnica pianística y estudios para piano y teclados.'),
('Métodos de vientos y aerófonos','metodos-vientos-aerofonos','Métodos y estudios para flautas, clarinetes, saxofones, metales y otros aerófonos.'),
('Métodos de percusión y batería','metodos-percusion-bateria','Métodos, coordinación, técnica, ritmo y estudios de percusión y batería.'),
('Métodos de bajo eléctrico','metodos-bajo-electrico','Métodos y estudios para bajo eléctrico.'),
('Métodos de armónica','metodos-armonica','Métodos y estudios para armónica diatónica y cromática.'),
('Métodos de charango, ukelele y mandolín','metodos-charango-ukelele-mandolin','Métodos para instrumentos de cuerda pulsada distintos de la guitarra.'),
('Métodos de violín','metodos-violin','Métodos, técnica y estudios para violín.'),
('Métodos de acordeón y bandoneón','metodos-acordeon-bandoneon','Métodos y estudios para acordeón y bandoneón.'),
('Infancia, escuela y recursos didácticos','infancia-escuela-recursos-didacticos','Música para la infancia, repertorio escolar, actividades y recursos para el aula.'),
('Inclusión y musicoterapia','inclusion-musicoterapia','Materiales sobre música, inclusión, discapacidad y musicoterapia.'),
('Pedagogía musical general','pedagogia-musical-general','Fundamentos y perspectivas generales de pedagogía y educación musical.')
on conflict (slug) do update set name=excluded.name,description=excluded.description;

with source as (
 select d.id,lower(coalesce(d.title,'')||' '||coalesce(d.category,'')||' '||coalesce(array_to_string(d.tags,' '),'')) haystack
 from public.documents d where d.is_published and d.collection_id=(select id from public.collections where slug='metodos-para-guitarra')
)
update public.documents d set collection_id=case
 when s.haystack ~ 'arm[oó]nica|harmonica' then (select id from public.collections where slug='metodos-armonica')
 when s.haystack ~ 'bater[ií]a|percusi[oó]n|candombl[eé]|ritmica' then (select id from public.collections where slug='metodos-percusion-bateria')
 when s.haystack ~ 'viol[ií]n' then (select id from public.collections where slug='metodos-violin')
 when s.haystack ~ 'acorde[oó]n|bandone[oó]n' then (select id from public.collections where slug='metodos-acordeon-bandoneon')
 when s.haystack ~ 'sax|clarinete|trompeta|tromb[oó]n|bombardino|flauta|gaita|vientos' then (select id from public.collections where slug='metodos-vientos-aerofonos')
 when s.haystack ~ 'charango|ukulele|ukelele|mandol[ií]n' then (select id from public.collections where slug='metodos-charango-ukelele-mandolin')
 when s.haystack ~ 'bajo' then (select id from public.collections where slug='metodos-bajo-electrico')
 when s.haystack ~ 'piano|teclado' then (select id from public.collections where slug='metodos-piano-teclados')
 else (select id from public.collections where slug='metodos-para-guitarra') end
from source s where d.id=s.id;

with source as (
 select d.id,lower(coalesce(d.title,'')||' '||coalesce(d.category,'')||' '||coalesce(array_to_string(d.tags,' '),'')) haystack
 from public.documents d where d.is_published and d.collection_id=(select id from public.collections where slug='didactica-docencia-investigacion-musical')
)
update public.documents d set collection_id=case
 when s.haystack ~ 'autis|discapacidad|inclusi[oó]n|musicoterap' then (select id from public.collections where slug='inclusion-musicoterapia')
 when s.haystack ~ 'niñ|infantil|pequeñ|aula|jard[ií]n|preescolar|escuela|grado|escolar|canciones|c[aá]nones|actividad|ritmo workshop' then (select id from public.collections where slug='infancia-escuela-recursos-didacticos')
 when s.haystack ~ 'investigaci[oó]n|formaci[oó]n docente|docente|enseñanza|did[aá]ctica|pedagog|evaluaci[oó]n|gesti[oó]n|educaci[oó]n musical|educaci[oó]n general' then (select id from public.collections where slug='didactica-docencia-investigacion-musical')
 else (select id from public.collections where slug='pedagogia-musical-general') end
from source s where d.id=s.id;

update public.collections c set parent_id=case
 when c.name in ('Métodos para guitarra','Eduardo Falú — Guitarra Álbum','Escuela Razonada de la Guitarra — Emilio Pujol','La Escuela de la Guitarra — Mario Rodríguez Arenas','Método completo de guitarra — Ferdinando Carulli','Método para guitarra — Vicente Gascón','Método Sagreras — guitarra','Vamos a tocar la guitarra — Silvia Jedwabny','Métodos de charango, ukelele y mandolín') then (select id from public.collections where slug='area-guitarra')
 when c.name in ('Álbum para órgano electrónico — Ediciones Melos','Enseñanza elemental del piano — Rita Kurzmann Leuchter','Métodos de piano y teclados') then (select id from public.collections where slug='area-teclados')
 when c.name in ('12 Canciones Populares Americanas','Himnos y canciones patrias','Métodos de canto y técnica vocal','Repertorio coral') then (select id from public.collections where slug='area-voz-coro')
 when c.name in ('Iniciación a la flauta dulce — Judith Akoschky y Mario Videla','Método completo para flauta dulce contralto — Mario Videla','Métodos de vientos y aerófonos','Métodos de armónica','Métodos de acordeón y bandoneón') then (select id from public.collections where slug='area-vientos')
 when c.name in ('Método práctico de violín — Nicolás Laoureux','Métodos de violín','Métodos de bajo eléctrico') then (select id from public.collections where slug='area-cuerdas-bajos')
 when c.name='Métodos de percusión y batería' then (select id from public.collections where slug='area-percusion')
 when c.name in ('El libro real del tango','Tango — partituras y cancioneros') then (select id from public.collections where slug='area-tango')
 when c.name in ('Álbum Cecilia','Colección Folklore — Melos','Folklore argentino — obras y canciones','Fundamentales de la música argentina — transcripciones','Leyendas y fábulas — Sandra Motta') then (select id from public.collections where slug='area-folklore')
 when c.name in ('Cancionero popular y música popular','Jazz — teoría y práctica','Rock para armónica') then (select id from public.collections where slug='area-popular-jazz')
 when c.name in ('Anatomía de la Melancolía — Gerardo Gandini','Música clásica') then (select id from public.collections where slug='area-clasica')
 when c.name in ('Ariel Ramírez 100 años — cuarteto de cuerdas','Música contemporánea y de cámara','Principios de orquestación — Nikolai Rimsky-Korsakov') then (select id from public.collections where slug='area-camara')
 when c.name in ('Cuadernos de Música — La Química','Curso de Teoría Razonada — Athos Palma','Solfeo de los solfeos — Lemoine y Carulli','Solfeo y lenguaje musical','Solfeos Hablados y Cantados — Pozzoli','Teoría, armonía y análisis musical') then (select id from public.collections where slug='area-teoria')
 when c.name in ('Cancioneros infantiles y repertorio escolar','Didáctica, docencia e investigación musical','El Cantar Tiene Sentido — Violeta Hemsy de Gainza','El luthier en el aula — Carmelo Saitta','Música en la escuela — Natalia Gómez Anguita','Infancia, escuela y recursos didácticos','Inclusión y musicoterapia','Pedagogía musical general') then (select id from public.collections where slug='area-educacion')
 when c.name='Historia, musicología y ensayo musical' then (select id from public.collections where slug='area-historia')
 when c.name='Revisión de metadatos e identidad de archivo' then (select id from public.collections where slug='area-revision')
 else null end
where c.slug not like 'area-%';
