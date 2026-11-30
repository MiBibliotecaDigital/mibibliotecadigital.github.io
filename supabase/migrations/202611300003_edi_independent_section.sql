update public.curriculum_subjects
set year = null
where subject_type = 'institutional'
  and name in (
    'Taller de Alfabetización Académica',
    'Taller de Música Popular',
    'Taller de Folklore (Danza)',
    'Taller de Teatro'
  );
