
export function createProfesoradoFeature(options){
  const db=options.db,live=options.live,esc=options.esc,toast=options.toast;
  const getBooks=options.getBooks,getRole=options.getRole,getMe=options.getMe,getPage=options.getPage,openBook=options.openBook,refresh=options.refresh;
  let subjects=[],links=[];
  async function loadData(){
    if(!live||!db){subjects=[];links=[];return}
    const a=await db.from('curriculum_subjects').select('*');
    if(a.error){subjects=[];toast('No se pudo cargar el plan de Profesorado: '+a.error.message)}
    else subjects=(a.data||[]).sort((x,y)=>(x.year??99)-(y.year??99)||(x.position||0)-(y.position||0));
    const b=await db.from('curriculum_subject_bibliography').select('subject_id,document_id,sort_order').order('sort_order');
    if(b.error){links=[];toast('No se pudo cargar la bibliografía recomendada: '+b.error.message)}
    else links=b.data||[];
  }
  function reset(){subjects=[];links=[]}
  function yearLabel(year){return year===1?'Primer año':year===2?'Segundo año':year===3?'Tercer año':'Cuarto año'}
  function ordinal(year){return year===1?'1.er año':year===2?'2.º año':year===3?'3.er año':'4.º año'}
  function isEdiOverview(subject){return subject?.subject_type==='institutional'&&subject.name==='Marco general del Espacio de Definición Institucional'}
  function isEdiUnit(subject){return subject?.subject_type==='institutional'&&!isEdiOverview(subject)}
  function shortField(field){
    if(field==='Formación Específica')return'Específica';
    if(field==='Formación en la Práctica Profesional')return'Práctica Profesional';
    if(field==='Formación General')return'General';
    if(field==='Espacio de Definición Institucional')return'EDI';
    return field||'Institucional';
  }
  function bibliographyFor(subjectId){
    const books=getBooks()||[];
    return links.filter(x=>x.subject_id===subjectId).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0))
      .map(x=>books.find(book=>book.id===x.document_id)).filter(Boolean);
  }
  function contentMarkup(value){
    const lines=String(value||'').split(/\r?\n/),parts=[];let bullets=[];
    const flush=()=>{if(bullets.length){parts.push('<ul class="curriculum-topic-list">'+bullets.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>');bullets=[]}};
    for(const raw of lines){
      const line=raw.trim();if(!line){flush();continue}
      const bullet=line.match(/^(?:●|•|[-–—])\s*(.*)$/);
      if(bullet){bullets.push(bullet[1]);continue}
      flush();parts.push('<p>'+esc(line)+'</p>');
    }
    flush();return parts.join('');
  }
  function page(){
    const regular=subjects.filter(x=>x.subject_type==='subject');
    const ediUnits=subjects.filter(isEdiUnit).sort((a,b)=>(a.name||'').localeCompare(b.name||'','es',{sensitivity:'base'}));
    const ediOverview=subjects.find(isEdiOverview);
    const total=regular.reduce((n,x)=>n+Number(x.hours||0),0)+ediUnits.reduce((n,x)=>n+Number(x.hours||0),0);
    const years=[1,2,3,4].map(year=>{
      const rows=regular.filter(x=>Number(x.year)===year),hours=rows.reduce((n,x)=>n+Number(x.hours||0),0);
      return '<details class="curriculum-year"><summary><span class="curriculum-year-title"><b>'+yearLabel(year)+'</b><small>'+rows.length+' materias</small></span><span class="curriculum-year-hours">'+hours+' horas</span></summary><div class="curriculum-subject-list">'+rows.map(subject=>{
        return '<button class="curriculum-subject-row" type="button" data-curriculum-subject="'+esc(subject.id)+'"><span class="curriculum-subject-number">'+String(subject.subject_number||'').padStart(2,'0')+'</span><span class="curriculum-subject-main"><b>'+esc(subject.name)+'</b><small>'+esc(shortField(subject.training_field))+'</small></span><span class="curriculum-subject-hours">'+Number(subject.hours||0)+' h</span><span class="curriculum-row-chevron">›</span></button>';
      }).join('')+'</div></details>';
    }).join('');
    const ediRows=ediUnits.map(subject=>'<button class="curriculum-subject-row curriculum-edi-row" type="button" data-curriculum-subject="'+esc(subject.id)+'"><span class="curriculum-subject-number">EDI</span><span class="curriculum-subject-main"><b>'+esc(subject.name)+'</b><small>Espacio de Definición Institucional · sin año asignado</small></span><span class="curriculum-subject-hours">'+Number(subject.hours||0)+' h</span><span class="curriculum-row-chevron">›</span></button>').join('');
    return '<div class="heading curriculum-heading"><div><span class="eyebrow">PLAN DE ESTUDIOS</span><h1>Profesorado</h1><p>Profesorado de Música · Orientación en Educación Musical</p></div><span class="tag">Diseño curricular</span></div>'+
      '<section class="curriculum-intro panel"><p>Las 37 materias del diseño se organizan por año. Los cuatro Espacios de Definición Institucional (EDI) se muestran en una sección independiente: no tienen un año ni un orden curricular fijo. Abrí cada unidad para consultar presentación, contenidos, carga horaria, correlatividades y bibliografía.</p><div class="curriculum-stat-grid"><div><b>37</b><span>materias del diseño</span></div><div><b>4</b><span>espacios EDI</span></div><div><b>'+total.toLocaleString('es-AR')+'</b><span>horas totales</span></div><div><b>4</b><span>años de cursada</span></div></div><div class="curriculum-fields"><span><i class="field-dot specific"></i> Formación Específica · 60%</span><span><i class="field-dot general"></i> Formación General · 25%</span><span><i class="field-dot practice"></i> Práctica Profesional · 15%</span></div></section>'+
      '<div class="curriculum-section-heading"><div><h2>Trayecto por año</h2><p>37 materias · 2.784 horas</p></div></div>'+
      '<section class="curriculum-tree">'+(regular.length?years:'<div class="panel">Todavía no se cargó el contenido curricular.</div>')+'</section>'+
      '<section class="curriculum-edi-section"><div class="curriculum-section-heading"><h2>Espacios de Definición Institucional (EDI)</h2><p>Cuatro espacios de 64 horas cada uno, sin año ni orden curricular asignado.</p></div><div class="curriculum-subject-list curriculum-edi-list">'+(ediRows||'<p class="curriculum-empty-bibliography">Todavía no se cargaron espacios EDI.</p>')+'</div></section>'+
      (ediOverview?'<section class="curriculum-edi panel"><div class="curriculum-edi-label">MARCO GENERAL</div><div><h2>'+esc(ediOverview.name)+'</h2><p>256 horas institucionales disponibles para los Espacios de Definición Institucional.</p><p>El diseño curricular permite que cada institución defina las propuestas, sus formatos y su organización. Los EDI se muestran aquí separados de las materias anuales.</p></div><button class="secondary" type="button" data-curriculum-subject="'+esc(ediOverview.id)+'">Ver marco general</button></section>':'')+
      '<p class="footnote">Las 37 materias y el marco general del E.D.I. proceden del Diseño Curricular. Los cuatro espacios EDI se incorporaron a partir de la oferta institucional publicada y de referencias curriculares complementarias; sus fichas son síntesis orientativas, no transcripciones literales de programas vigentes.</p>';
  }
  function adminPage(){
    const regular=subjects.filter(x=>x.subject_type==='subject');
    const ediUnits=subjects.filter(isEdiUnit).sort((a,b)=>(a.name||'').localeCompare(b.name||'','es',{sensitivity:'base'}));
    const list=[...regular,...ediUnits];
    const rows=list.map(subject=>{
      const count=links.filter(x=>x.subject_id===subject.id).length;
      const isEdi=isEdiUnit(subject);
      const location=isEdi?'EDI · Sin año asignado':ordinal(Number(subject.year))+' · '+esc(shortField(subject.training_field));
      return '<div class="curriculum-admin-row '+(isEdi?'curriculum-admin-edi':'')+'"><div><b>'+esc(subject.name)+'</b><small>'+location+' · '+Number(subject.hours||0)+' h</small></div><span class="curriculum-assigned-count">'+count+' '+(count===1?'libro':'libros')+'</span><button class="secondary" type="button" data-curriculum-manage="'+esc(subject.id)+'">Asignar libros</button></div>';
    }).join('');
    return '<div class="heading"><div><span class="eyebrow">ADMINISTRACIÓN</span><h1>Bibliografía del Profesorado</h1><p>Asigná los libros de la biblioteca que querés recomendar en cada materia o EDI.</p></div></div><div class="panel curriculum-admin-intro"><b>Asignación manual</b><p>Solo se ofrecen documentos publicados en la biblioteca. La bibliografía no se asigna automáticamente: cada selección que hagas aparecerá en la ficha correspondiente para los alumnos.</p><span>'+list.length+' unidades curriculares disponibles · '+(getBooks()||[]).length+' libros publicados para seleccionar</span></div><div class="curriculum-admin-list">'+rows+'</div>';
  }
  function openSubject(subjectId){
    const subject=subjects.find(x=>x.id===subjectId);if(!subject)return;
    const list=bibliographyFor(subject.id),isEdi=isEdiUnit(subject),isOverview=isEdiOverview(subject);
    const eyebrow=isOverview?'MARCO GENERAL DEL E.D.I.':(isEdi?'ESPACIO DE DEFINICIÓN INSTITUCIONAL · EDI':ordinal(Number(subject.year))+' · MATERIA '+String(subject.subject_number||''));
    const m=document.createElement('div');m.className='modal-bg curriculum-modal-bg';
    m.innerHTML='<section class="modal curriculum-modal"><header class="curriculum-modal-header"><div><span class="eyebrow">'+eyebrow+'</span><h2>'+esc(subject.name)+'</h2><p>'+esc(subject.training_field)+' · '+Number(subject.hours||0)+' horas</p></div><button id="curriculum-close" type="button" class="secondary">Cerrar ×</button></header>'+
      '<div class="curriculum-modal-body"><section class="curriculum-detail-section"><h3>Presentación y contenidos mínimos</h3><div class="curriculum-content-body">'+contentMarkup(subject.content)+'</div></section>'+
      '<section class="curriculum-detail-section curriculum-correlatives"><h3>Correlatividades</h3><p>'+esc(subject.correlatives||'El diseño no indica correlatividades para este espacio.')+'</p>'+(subject.correlatives_note?'<p class="curriculum-note">'+esc(subject.correlatives_note)+'</p>':'')+'</section>'+
      '<section class="curriculum-detail-section curriculum-bibliography"><div class="curriculum-bibliography-heading"><div><h3>Bibliografía recomendada</h3><p>Materiales seleccionados de la biblioteca.</p></div>'+(getRole()==='admin'&&!isOverview?'<button class="secondary" id="curriculum-edit-bibliography" type="button">Administrar</button>':'')+'</div>'+
      (list.length?'<div class="curriculum-book-list">'+list.map(book=>'<button type="button" class="curriculum-book-link" data-open-curriculum-book="'+esc(book.id)+'"><span class="curriculum-book-icon">PDF</span><span><b>'+esc(book.title)+'</b><small>'+esc(book.author||'Autor no indicado')+(book.year?' · '+esc(book.year):'')+'</small></span><i>›</i></button>').join('')+'</div>':'<div class="curriculum-empty-bibliography">Todavía no se asignó bibliografía recomendada para esta materia.</div>')+
      '</section></div></section>';
    document.body.append(m);
    m.querySelector('#curriculum-close').onclick=()=>m.remove();
    m.addEventListener('click',e=>{if(e.target===m)m.remove()});
    m.querySelector('#curriculum-edit-bibliography')?.addEventListener('click',()=>{m.remove();openManager(subject.id)});
    m.querySelectorAll('[data-open-curriculum-book]').forEach(button=>button.onclick=()=>{const id=button.dataset.openCurriculumBook;m.remove();openBook(id)});
  }
  function openManager(subjectId){
    if(getRole()!=='admin'||!live||!db){toast('La asignación de bibliografía requiere una sesión de administración real.');return}
    const subject=subjects.find(x=>x.id===subjectId);if(!subject||isEdiOverview(subject)){toast('El marco general del E.D.I. no es una unidad asignable.');return}
    const current=new Set(links.filter(x=>x.subject_id===subjectId).map(x=>x.document_id));
    const selected=new Set(current),allBooks=[...(getBooks()||[])];
    const m=document.createElement('div');m.className='modal-bg curriculum-modal-bg';
    m.innerHTML='<section class="modal curriculum-picker-modal"><header class="curriculum-modal-header"><div><span class="eyebrow">BIBLIOGRAFÍA RECOMENDADA</span><h2>'+esc(subject.name)+'</h2><p>'+(isEdiUnit(subject)?'EDI · Sin año asignado':'Materia · '+ordinal(Number(subject.year)))+' · Elegí los libros que querés mostrar a los alumnos.</p></div><button id="picker-close" type="button" class="secondary">Cerrar ×</button></header><label class="curriculum-search-label">Buscar en la biblioteca<input id="curriculum-book-search" type="search" placeholder="Título, autor o tema…"></label><div class="curriculum-picker-summary"><span id="curriculum-selected-count">'+selected.size+' seleccionados</span><span>'+allBooks.length+' libros publicados</span></div><div id="curriculum-book-picker-list" class="curriculum-picker-list"></div><footer class="curriculum-picker-footer"><button id="picker-cancel" type="button" class="secondary">Cancelar</button><button id="picker-save" type="button" class="primary">Guardar bibliografía</button></footer></section>';
    document.body.append(m);
    const list=m.querySelector('#curriculum-book-picker-list'),search=m.querySelector('#curriculum-book-search');
    const count=m.querySelector('#curriculum-selected-count'),save=m.querySelector('#picker-save');
    const updateCount=()=>{count.textContent=selected.size+' seleccionados';save.disabled=selected.size===current.size&&[...selected].every(id=>current.has(id))};
    const draw=()=>{
      const q=String(search.value||'').trim().toLocaleLowerCase('es');
      const filtered=allBooks.filter(book=>!q||(book.title+' '+book.author+' '+book.category+' '+(book.tags||[]).join(' ')).toLocaleLowerCase('es').includes(q))
        .sort((a,b)=>(a.title||'').localeCompare(b.title||'','es',{sensitivity:'base'}));
      list.innerHTML=filtered.length?filtered.map(book=>'<label class="curriculum-picker-book"><input type="checkbox" data-curriculum-doc="'+esc(book.id)+'" '+(selected.has(book.id)?'checked':'')+'><span><b>'+esc(book.title)+'</b><small>'+esc(book.author||'Autor no indicado')+(book.year?' · '+esc(book.year):'')+'</small></span></label>').join(''):'<p class="curriculum-empty-bibliography">No se encontraron libros con ese criterio.</p>';
      list.querySelectorAll('[data-curriculum-doc]').forEach(input=>input.onchange=()=>{input.checked?selected.add(input.dataset.curriculumDoc):selected.delete(input.dataset.curriculumDoc);updateCount()});
    };
    const close=()=>m.remove();
    m.querySelector('#picker-close').onclick=close;m.querySelector('#picker-cancel').onclick=close;
    m.addEventListener('click',e=>{if(e.target===m)close()});
    search.oninput=draw;draw();updateCount();
    save.onclick=async()=>{
      const additions=[...selected].filter(id=>!current.has(id)),removals=[...current].filter(id=>!selected.has(id));
      save.disabled=true;save.textContent='Guardando…';
      try{
        if(additions.length){
          const maxSort=links.filter(x=>x.subject_id===subjectId).reduce((n,x)=>Math.max(n,Number(x.sort_order||0)),0);
          const result=await db.from('curriculum_subject_bibliography').insert(additions.map((id,i)=>({subject_id:subjectId,document_id:id,sort_order:maxSort+i+1,assigned_by:getMe()?.id||null})));
          if(result.error)throw result.error;
        }
        if(removals.length){
          const result=await db.from('curriculum_subject_bibliography').delete().eq('subject_id',subjectId).in('document_id',removals);
          if(result.error)throw result.error;
        }
        const result=await db.from('curriculum_subject_bibliography').select('subject_id,document_id,sort_order').order('sort_order');
        if(result.error)throw result.error;links=result.data||[];
        close();toast('Bibliografía de la unidad curricular actualizada.');
        if(getPage()==='profesoradoAdmin')refresh();else openSubject(subjectId);
      }catch(error){
        await loadData();toast('No se pudo guardar la bibliografía: '+(error.message||'Error inesperado'));
        save.disabled=false;save.textContent='Guardar bibliografía';
      }
    };
  }
  return {loadData,reset,page,adminPage,openSubject,openManager};
}
