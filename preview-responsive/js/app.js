import{createClient}from'https://esm.sh/@supabase/supabase-js@2';
import{createProfesoradoFeature}from'./profesorado.js?v=20261213-benefits-multi-role-v2';
function loadUiPreferences(){
 const defaults={sortBy:'title',sortDir:'asc',viewMode:'grid',density:3,theme:'light'};
 try{
  const saved=JSON.parse(localStorage.getItem('mbd-ui-preferences')||'{}');
  const theme=localStorage.getItem('mbd-theme')==='dark'?'dark':'light';
  return {
   sortBy:['title','year','pages'].includes(saved.sortBy)?saved.sortBy:defaults.sortBy,
   sortDir:['asc','desc'].includes(saved.sortDir)?saved.sortDir:defaults.sortDir,
   viewMode:['grid','list'].includes(saved.viewMode)?saved.viewMode:defaults.viewMode,
   density:[2,3,4,5].includes(Number(saved.density))?Number(saved.density):defaults.density,
   theme
  };
 }catch{return defaults}
}
const c=window.BIBLIOTECA_CONFIG||{},live=!!(c.supabaseUrl&&c.supabaseAnonKey&&c.demoMode===false),db=live?createClient(c.supabaseUrl,c.supabaseAnonKey):null,root=document.querySelector('#app'),uiPreferences=loadUiPreferences();
let me=null,role='student',roles=['student'],benefitRequests=[],notifications=[],page='home',query='',selectedBookId='',bookReturnPage='catalog',books=[],pendingDocs=[],users=[],collections=[],selectedFiles=[],uploadInProgress=false,metadataInProgress=false,metadataCancelRequested=false,metadataQueueProgress={done:0,total:0,failed:0},favs=new Set(),favoriteMutations=new Set(),selectedInstallerFiles=[],installerUploadInProgress=false,history=[],sortBy=uiPreferences.sortBy,sortDir=uiPreferences.sortDir,viewMode=uiPreferences.viewMode,density=uiPreferences.density,filterCollection='',filterCategory='',filterTags=new Set(),bookAdminStatus='all',selectedBookIds=new Set();
let themeMode=uiPreferences.theme;document.documentElement.dataset.theme=themeMode;
let passwordRecoveryMode=(()=>{try{const h=new URLSearchParams(location.hash.replace(/^#/,'')),q=new URLSearchParams(location.search);return h.get('type')==='recovery'||q.get('type')==='recovery'||h.has('error_code')||q.has('error_code')}catch{return false}})();
let passwordRecoveryEventReceived=false;

let thumbnailBatchRunning=false,accountAccessCheckRunning=false;

const APP_BUILD='20261223-thumbnail-jbig2-wasm-v2';
function cleanBuildUrl(){
 try{
  const url=new URL(location.href);
  let changed=false;
  for(const key of ['mbd-build','refresh','mbd-refresh']){
   if(url.searchParams.has(key)){url.searchParams.delete(key);changed=true}
  }
  if(changed)window.history.replaceState(window.history.state,'',url.toString());
 }catch{}
}
cleanBuildUrl();
const BUILD_ATTEMPT_KEY='mbd-build-attempted';
let buildCheckRunning=false;
async function checkForNewBuild(){
 if(buildCheckRunning||!navigator.onLine)return;
 buildCheckRunning=true;
 try{
  const response=await fetch('version.json?check='+Date.now(),{cache:'no-store',headers:{Accept:'application/json'}});
  if(!response.ok)return;
  const remote=await response.json();
  const remoteBuild=String(remote?.build||'');
  if(!remoteBuild)return;
  if(remoteBuild===APP_BUILD){try{sessionStorage.removeItem(BUILD_ATTEMPT_KEY)}catch{};return}
  let attempted='';
  try{attempted=sessionStorage.getItem(BUILD_ATTEMPT_KEY)||''}catch{return}
  if(attempted===remoteBuild)return;
  if(uploadInProgress||metadataInProgress||thumbnailBatchRunning)return;
  try{sessionStorage.setItem(BUILD_ATTEMPT_KEY,remoteBuild)}catch{return}
  window.location.reload();
 }catch(error){console.debug('No se pudo consultar la versión nueva:',error?.message||error)}
 finally{buildCheckRunning=false}
}
setTimeout(checkForNewBuild,2500);
setInterval(checkForNewBuild,60000);
window.addEventListener('focus',checkForNewBuild);
window.addEventListener('focus',checkAccountAccess);
setInterval(checkAccountAccess,30000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkForNewBuild()});
const coverThumbnailCache=new Map(),coverThumbnailPending=new Set(),coverThumbnailFailed=new Set(),coverThumbnailPromises=new Map();let coverObserver=null,coverQueue=[],coverWorkers=0;let coverSessionEpoch=0;
const sample=[['d1','Atlas del Archipielago Luminario','Elena Mar de Papel','Geografia imaginaria','atlas-luminario.pdf','sea'],['d2','Herbario de Arrecife Azul','Tomas del Invernadero','Naturaleza','herbario-arrecife-azul.pdf','leaf'],['d3','Cuaderno musical de Ciudad Resonante','Mara Afinacion','Musica','cuaderno-musica-ciudad.pdf','amber']].map(x=>({id:x[0],title:x[1],author:x[2],category:x[3],year:2026,pages:1,size:'PDF de muestra',provider:'demo',path:'/demo/pdfs/'+x[4],tone:x[5]}));
const demoUsers=[{name:'Administracion de prueba',email:'admin@biblioteca.local',role:'admin',status:'Activo'},{name:'Estudiante de ejemplo',email:'demo@biblioteca.local',role:'student',status:'Activo'}];
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x])),label=r=>r==='admin'?'Administrador':r==='editor'?'Editor':r==='teacher'?'Docente':r==='institutional_librarian'?'Bibliotecario/a institucional':(r==='student'||r==='reader')?'Estudiante':'Usuario',hasRole=value=>roles.includes(value),rolesLabel=list=>(list||[]).map(label).join(' + '),canManageCatalog=()=>hasRole('admin')||hasRole('editor');
function toast(s){let n=document.createElement('div');n.className='toast';n.textContent=s;document.body.append(n);setTimeout(()=>n.remove(),2800)}
const profesorado=createProfesoradoFeature({db,live,esc,toast,getBooks:()=>books,getRole:()=>role,getHasRole:hasRole,getMe:()=>me,getPage:()=>page,openBook,refresh:()=>render()});
const ICONS={
 search:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
 home:'<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
 explore:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 heart:'<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
 folder:'<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
 gift:'<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M12 9v12M3 13h18M12 9H7.5a2.5 2.5 0 1 1 2.5-2.5C10 8 12 9 12 9Zm0 0h4.5A2.5 2.5 0 1 0 14 6.5C14 8 12 9 12 9Z"/>',
 education:'<path d="m22 10-10-5-10 5 10 5 10-5Z"/><path d="M6 12.5V17c3.5 3 8.5 3 12 0v-4.5M22 10v6"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
 file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>'
};
function icon(name,size=22){return '<svg class="ic" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[name]+'</svg>'}
function topLink(p,t){return '<button type="button" class="tn-link'+(page===p?' active':'')+'" data-page="'+p+'">'+t+'</button>'}
function menuItem(p,t,extra){return '<button type="button" class="um-item'+(extra?' '+extra:'')+(page===p?' active':'')+'" data-page="'+p+'" role="menuitem">'+t+'</button>'}
function tabItem(p,t,ic){return '<button type="button" class="tab-item'+(page===p?' active':'')+'" data-page="'+p+'">'+icon(ic,22)+'<span>'+t+'</span></button>'}

function notificationItemsMarkup(){
 if(!notifications.length)return '<div class="notification-empty">No tenés notificaciones.</div>';
 return notifications.slice(0,20).map(item=>'<button type="button" class="notification-item'+(item.read_at?'':' unread')+'" data-notification-open="'+esc(item.id)+'" data-target-type="'+esc(item.target_type||'')+'" data-target-id="'+esc(item.target_id||'')+'" data-target-path="'+esc(item.target_path||'')+'"><span class="notification-item-title">'+esc(item.title)+'</span><span class="notification-item-body">'+esc(item.body)+'</span><time>'+new Date(item.created_at).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'})+'</time></button>').join('');
}
function notificationUnreadCount(){return notifications.filter(item=>!item.read_at).length}
function updateNotificationBell(){
 const count=notificationUnreadCount(),badge=document.querySelector('#notification-count'),list=document.querySelector('#notification-list'),sub=document.querySelector('.notification-panel-heading span');
 if(badge){badge.textContent=count>99?'99+':String(count);badge.hidden=count===0}
 if(list)list.innerHTML=notificationItemsMarkup();
 if(sub)sub.textContent=count+' sin leer';
 bindNotificationActions();
}
async function refreshNotifications(){
 if(!live||!me?.id)return [];
 const {data,error}=await db.from('notifications').select('id,category,event_type,title,body,target_type,target_id,target_path,created_at,read_at').eq('recipient_id',me.id).order('created_at',{ascending:false}).limit(30);
 if(error){console.warn('No se pudieron cargar las notificaciones:',error.message);return notifications}
 notifications=data||[];updateNotificationBell();return notifications;
}
function bindNotificationActions(){
 document.querySelectorAll('[data-notification-open]').forEach(button=>button.onclick=async()=>{
  const notificationId=button.dataset.notificationOpen,targetType=button.dataset.targetType,targetId=button.dataset.targetId,targetPath=button.dataset.targetPath;button.disabled=true;
  try{
   const readAt=new Date().toISOString();
   const result=await db.from('notifications').update({read_at:readAt}).eq('id',notificationId);
   if(result.error)throw result.error;
   const entry=notifications.find(item=>item.id===notificationId);if(entry)entry.read_at=readAt;
   updateNotificationBell();
   const menu=document.querySelector('.notification-menu');if(menu)menu.open=false;
   if(targetType==='benefit_request'&&targetId)await openBenefitRequest(targetId);
   else if(targetType==='page'&&['institutionalLibrary','digitizationRequests','home','catalog','favorites','collections','benefits'].includes(targetPath)){page=targetPath;render()}
  }catch(error){button.disabled=false;toast('No se pudo abrir la notificación: '+error.message)}
 });
}

function shellHeader(){
 const initial=String(me?.name||'?').trim().charAt(0).toUpperCase()||'?';
 const teacher=hasRole('teacher')&&!hasRole('admin')?menuItem('profesoradoAdmin','Mis materias'):'';
 const institutionalMenu=(hasRole('admin')||hasRole('institutional_librarian'))?'<div class="um-group">Biblioteca institucional</div>'+menuItem('institutionalLibrary','Catálogo físico')+menuItem('digitizationRequests','Digitalizaciones'):'';
 const admin=hasRole('admin')?'<div class="um-group">Administración</div>'+menuItem('profesoradoAdmin','Profesorado · Bibliografía')+menuItem('users','Usuarios')+menuItem('books','Administrar libros')+menuItem('upload','Subir PDFs')+menuItem('installers','Subir instaladores')+menuItem('settings','Configuración'):hasRole('editor')?'<div class="um-group">Edición</div>'+menuItem('books','Administrar libros'):'';
 return '<header class="topbar"><button type="button" class="tb-brand" data-page="home" aria-label="Ir al inicio"><span class="tb-mark">B</span><span class="tb-name">Mi Biblioteca</span></button>'+
 '<nav class="tb-nav" aria-label="Principal">'+topLink('home','Inicio')+topLink('catalog','Explorar')+topLink('favorites','Favoritos')+topLink('collections','Colecciones')+topLink('profesorado','Profesorado')+topLink('benefits','Beneficios')+'</nav>'+
 '<label class="tb-search">'+icon('search',18)+'<input id="search" type="search" placeholder="Buscar título, autor o tema" autocomplete="off" value="'+esc(query)+'"></label>'+
 '<details class="notification-menu"><summary class="notification-trigger" aria-label="Notificaciones">'+icon('bell',21)+'<span id="notification-count" class="notification-count"'+(notificationUnreadCount()?'':' hidden')+'>'+(notificationUnreadCount()>99?'99+':notificationUnreadCount())+'</span></summary><div class="notification-panel"><div class="notification-panel-heading"><b>Notificaciones</b><span>'+notificationUnreadCount()+' sin leer</span></div><div id="notification-list">'+notificationItemsMarkup()+'</div></div></details><details class="user-menu"><summary class="um-trigger" aria-label="Menú de cuenta"><span class="um-avatar">'+esc(initial)+'</span></summary><div class="um-panel" role="menu"><div class="um-who"><b>'+esc(me.name)+'</b><small>'+rolesLabel(roles)+'</small></div>'+menuItem('account','Mi cuenta')+menuItem('profesorado','Profesorado','um-compact-only')+teacher+institutionalMenu+admin+'<div class="um-sep"></div><button type="button" id="theme-toggle" class="um-item">'+(themeMode==='dark'?'☀ Modo claro':'☾ Modo oscuro')+'</button><button type="button" id="logout" class="um-item">Cerrar sesión</button></div></details></header>';
}
function shellTabs(){return '<nav class="tabbar" aria-label="Navegación">'+tabItem('home','Inicio','home')+tabItem('catalog','Explorar','explore')+tabItem('favorites','Favoritos','heart')+tabItem('collections','Colecciones','folder')+tabItem('benefits','Beneficios','education')+tabItem('account','Cuenta','user')+'</nav>'}
function labelResponsiveTables(){
 document.querySelectorAll('.page table').forEach(t=>{
  const heads=[...t.querySelectorAll('th')].map(x=>x.textContent.trim());
  if(!heads.length)return;
  t.querySelectorAll('tr').forEach(tr=>{if(tr.querySelector('th'))return;[...tr.children].forEach((td,i)=>{if(heads[i]&&td.dataset.label!==heads[i])td.dataset.label=heads[i]})});
 });
}
let labelTablesQueued=false;
new MutationObserver(()=>{if(labelTablesQueued)return;labelTablesQueued=true;requestAnimationFrame(()=>{labelTablesQueued=false;labelResponsiveTables()})}).observe(document.documentElement,{childList:true,subtree:true});
function bindShellExtras(){
 document.querySelector('#hero-search')?.addEventListener('input',e=>{query=e.target.value;if(query.trim()){page='catalog';filterCollection='';filterCategory='';filterTags.clear();render();const input=document.querySelector('#search');input?.focus();if(input)input.setSelectionRange(query.length,query.length)}});
}
document.addEventListener('click',e=>{document.querySelectorAll('details.user-menu[open],details.notification-menu[open]').forEach(d=>{if(!d.contains(e.target))d.open=false})});
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('details.user-menu[open],details.notification-menu[open]').forEach(d=>{d.open=false})});
function toggleTheme(){themeMode=themeMode==='dark'?'light':'dark';document.documentElement.dataset.theme=themeMode;try{localStorage.setItem('mbd-theme',themeMode)}catch{};document.querySelectorAll('#theme-toggle').forEach(button=>{button.textContent=themeMode==='dark'?'☀ Modo claro':'☾ Modo oscuro';button.setAttribute('aria-label',themeMode==='dark'?'Cambiar a modo claro':'Cambiar a modo oscuro')})}
function refreshFilteredBooks(){const grid=document.querySelector('.page .grid,.page .book-list');if(grid)grid.innerHTML=filtered().map(card).join('');const count=document.querySelector('[data-results-count]');if(count)count.textContent=filtered().length+' libros';const summary=document.querySelector('.catalog-filter-summary');if(summary)summary.outerHTML=catalogFilterSummary(filtered().length);bindCatalogFilterActions();const selected=document.querySelector('#tag-filter-count');if(selected)selected.textContent=filterTags.size?filterTags.size+' seleccionadas':'Todas';document.querySelectorAll('[data-tag-filter]').forEach(input=>{input.checked=filterTags.has(input.value)});bindBooks()}

document.addEventListener('click',event=>{
 const control=document.querySelector('.tag-filter-control');
 if(!control||control.contains(event.target))return;
 const menu=control.querySelector('.tag-filter-menu'),trigger=control.querySelector('[data-tag-filter-toggle]');
 if(menu)menu.hidden=true;
 control.classList.remove('is-open');
 if(trigger)trigger.setAttribute('aria-expanded','false');
});


function loginShell(content){
 window.__BIBLIOTECA_READY__=true;
 root.innerHTML='<button id="theme-toggle" class="login-theme-toggle" type="button">'+(themeMode==='dark'?'☀ Modo claro':'☾ Modo oscuro')+'</button>'+(live?'':'<div class="demo-strip">Modo demostración · usuarios ficticios</div>')+'<main class="login"><section class="login-side">'+content+'</section></main>';
 document.querySelector('#theme-toggle').onclick=toggleTheme;
}
function login(msg=''){
 const notice=msg?'<div class="notice">'+esc(msg)+'</div>':'';
 const demo=live?'':'<div class="demo-box"><b>Cuentas ficticias</b>Administrador: admin@biblioteca.local <code>admin1234</code>Lector: demo@biblioteca.local <code>demo1234</code><small>Solo para probar la interfaz. No son cuentas reales ni protegen datos privados.</small></div>';
 const recovery=live?'<div class="login-auth-links"><button id="forgot-password" class="login-text-link" type="button">¿Olvidaste tu contraseña?</button></div>':'';
 loginShell('<form id="login"><div class="mark">B</div><h2>Bienvenido</h2><p>Ingresa para continuar a tu biblioteca.</p>'+notice+'<label>Correo o nombre de usuario<input name="email" type="text" autocomplete="username" required></label><label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">Ingresar →</button>'+recovery+demo+'</form>');
 document.querySelector('#login').onsubmit=signIn;
 document.querySelector('#forgot-password')?.addEventListener('click',()=>forgotPasswordForm());
}
function forgotPasswordForm(msg='',email=''){
 const notice=msg?'<div class="notice">'+esc(msg)+'</div>':'';
 loginShell('<form id="forgot-password-form"><div class="mark">B</div><h2>Recuperar contraseña</h2><p>Ingresá el correo electrónico asociado a tu cuenta. Te enviaremos un enlace para establecer una contraseña nueva.</p>'+notice+'<label>Correo electrónico<input name="email" type="email" autocomplete="email" value="'+esc(email)+'" required></label><button class="primary" type="submit">Enviar enlace →</button><div class="login-auth-links"><button id="back-to-login" class="login-text-link" type="button">Volver al inicio de sesión</button></div></form>');
 document.querySelector('#forgot-password-form').onsubmit=sendPasswordRecovery;
 document.querySelector('#back-to-login').onclick=()=>login();
}
async function sendPasswordRecovery(e){
 e.preventDefault();
 const form=e.currentTarget,email=String(new FormData(form).get('email')||'').trim().toLowerCase();
 const button=form.querySelector('button[type="submit"]');
 button.disabled=true;button.textContent='Enviando…';
 try{
  // Supabase redirects to the project's configured Site URL after email verification.
  const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:'https://mibibliotecadigital.github.io/'});
  if(error)throw error;
  forgotPasswordForm('Si existe una cuenta asociada a esa dirección, recibirás un correo con el enlace para restablecer la contraseña. Revisá también el correo no deseado.',email);
 }catch(error){
  console.error('Password recovery request failed:',error);
  forgotPasswordForm('No se pudo solicitar el enlace. Revisá la dirección e intentá nuevamente más tarde.',email);
 }
}
function clearAuthCallbackUrl(){
 try{
  const url=new URL(window.location.href);
  url.hash='';
  ['code','type','error','error_code','error_description'].forEach(key=>url.searchParams.delete(key));
  window.history.replaceState(window.history.state,'',url.pathname+url.search);
 }catch{}
}
function passwordRecoveryForm(msg=''){
 const notice=msg?'<div class="notice">'+esc(msg)+'</div>':'';
 loginShell('<form id="password-recovery-form"><div class="mark">B</div><h2>Elegir nueva contraseña</h2><p>El enlace fue validado. Establecé una contraseña nueva para tu cuenta.</p>'+notice+'<label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>Repetir contraseña<input name="password-confirm" type="password" autocomplete="new-password" minlength="8" required></label><button class="primary" type="submit">Guardar contraseña →</button><div class="login-auth-links"><button id="cancel-password-recovery" class="login-text-link" type="button">Volver al inicio de sesión</button></div></form>');
 document.querySelector('#password-recovery-form').onsubmit=updateRecoveredPassword;
 document.querySelector('#cancel-password-recovery').onclick=cancelPasswordRecovery;
}
async function updateRecoveredPassword(e){
 e.preventDefault();
 const form=e.currentTarget,data=new FormData(form);
 const password=String(data.get('password')||''),confirmation=String(data.get('password-confirm')||'');
 if(password.length<8)return passwordRecoveryForm('La contraseña debe tener al menos 8 caracteres.');
 if(password!==confirmation)return passwordRecoveryForm('Las contraseñas no coinciden. Volvé a ingresarlas.');
 const button=form.querySelector('button[type="submit"]');
 button.disabled=true;button.textContent='Guardando…';
 try{
  const {error}=await db.auth.updateUser({password});
  if(error)throw error;
  passwordRecoveryMode=false;
  passwordRecoveryEventReceived=false;
  try{await db.auth.signOut({scope:'local'})}catch(error){console.warn('Could not clear the recovery session:',error)}
  clearAuthCallbackUrl();
  login('La contraseña se actualizó correctamente. Ya podés ingresar con la nueva contraseña.');
 }catch(error){
  console.error('Password update failed:',error);
  passwordRecoveryForm('No se pudo actualizar la contraseña. Es posible que el enlace haya vencido; solicitá uno nuevo.');
 }
}
async function cancelPasswordRecovery(){
 try{await db.auth.signOut({scope:'local'})}catch(error){console.warn('Could not clear the recovery session:',error)}
 passwordRecoveryMode=false;
 passwordRecoveryEventReceived=false;
 clearAuthCallbackUrl();
 login();
}
async function signIn(e){
 e.preventDefault();
 const f=new FormData(e.currentTarget);
 const identifier=String(f.get('email')||'').trim().toLowerCase();
 const password=String(f.get('password')||'');
 if(!live){
  const a=identifier==='admin@biblioteca.local'&&password==='admin1234'?['Administracion de prueba','admin']:identifier==='demo@biblioteca.local'&&password==='demo1234'?['Lector de ejemplo','reader']:null;
  if(!a)return login('Credenciales incorrectas. Usa las cuentas de prueba.');
  const demoRole=a[1]==='reader'?'student':a[1];me={email:identifier,name:a[0],roles:[demoRole]};role=a[1];roles=[demoRole];books=sample;users=demoUsers;return render();
 }
 const result=await db.functions.invoke('username-login',{body:{identifier,password}});
 if(result.error){
  let message=result.data?.error||'Usuario o contraseña incorrectos.';
  try{const payload=await result.error.context?.json?.();if(payload?.error)message=payload.error}catch{}
  return login(message);
 }
 const response=result.data||{};
 if(response.blocked)return endBlockedSession(response.message||defaultAccountAccessMessage(response.status));
 if(!response.access_token||!response.refresh_token)return login(response.error||'No se recibió una sesión válida.');
 const saved=await db.auth.setSession({access_token:response.access_token,refresh_token:response.refresh_token});
 if(saved.error)return login(saved.error.message);
 await loadUser(saved.data.user);
}
async function loadUser(u){
 let {data:p,error}=await db.from('profiles').select('full_name,username,role,status,access_message').eq('id',u.id).single();
 if(error||!p)return endBlockedSession('No se pudo verificar el estado de tu cuenta. Volvé a iniciar sesión.');
 if(p.status!=='active')return endBlockedSession(defaultAccountAccessMessage(p.status,p.access_message));
 const {data:roleRows,error:roleError}=await db.from('profile_roles').select('role').eq('user_id',u.id);
 if(roleError)return endBlockedSession('No se pudieron verificar los permisos de tu cuenta. Volvé a iniciar sesión.');
 roles=[...new Set((roleRows||[]).map(x=>x.role))];
 if(!roles.length)roles=[p.role==='reader'?'student':p.role];
 me={id:u.id,email:u.email,username:p.username||'',name:p.full_name||u.email,roles:[...roles]};
 role=p.role;
 const {data:favoriteRows,error:favoriteError}=await db.from('user_favorites').select('document_id').eq('user_id',u.id);
 if(favoriteError){favs=new Set();console.warn('No se pudieron cargar los favoritos:',favoriteError.message);toast('No se pudieron cargar los favoritos de tu cuenta.');}
 else favs=new Set((favoriteRows||[]).map(row=>row.document_id));
let docQuery=db.from('documents').select('id,title,authors,publication_year,category,page_count,size_bytes,file_fingerprint,provider,demo_path,is_published,description,collection_id,tags,isbn,publisher,metadata_source,metadata_reviewed,upload_status,metadata_status,metadata_error,original_filename,uploaded_by,metadata_match_status,metadata_confidence,metadata_candidate,document_kind,metadata_checked_at,bibliographic_identifiers,metadata_evidence,has_thumbnail,created_at').order('title');if(!hasRole('admin')&&!hasRole('editor'))docQuery=docQuery.eq('is_published',true);let {data:d,error:de}=await docQuery;if(de){books=[];pendingDocs=[];toast(de.message)}else{const rows=d||[];const mapDoc=(x,i)=>({id:x.id,title:metadataTitleClean(x.title),author:(x.authors||[]).join(', '),authors:x.authors||[],year:x.publication_year||'',category:x.category||'General',pages:x.page_count||'—',pageCount:x.page_count||0,size:x.size_bytes?Math.round(x.size_bytes/1024)+' KB':'—',sizeBytes:x.size_bytes||0,fileFingerprint:x.file_fingerprint||null,provider:x.provider,path:x.demo_path||'',description:x.description||'',collectionId:x.collection_id||'',tags:x.tags||[],isbn:x.isbn||'',publisher:x.publisher||'',metadataSource:x.metadata_source||'filename',metadataReviewed:!!x.metadata_reviewed,uploadStatus:x.upload_status||'stored',metadataStatus:x.metadata_status||'pending',metadataError:x.metadata_error||'',originalFilename:x.original_filename||'',metadataMatchStatus:x.metadata_match_status||'unmatched',metadataConfidence:x.metadata_confidence??null,metadataCandidate:x.metadata_candidate||null,bibliographicIdentifiers:Array.isArray(x.bibliographic_identifiers)?x.bibliographic_identifiers:[],documentKind:x.document_kind||'unknown',metadataCheckedAt:x.metadata_checked_at||null,metadataEvidence:x.metadata_evidence||{},hasThumbnail:!!x.has_thumbnail,createdAt:x.created_at||null,uploadedBy:x.uploaded_by||null,tone:['sea','leaf','amber'][i%3]});books=rows.filter(x=>x.is_published).map(mapDoc);pendingDocs=hasRole('admin')||hasRole('editor')?rows.filter(x=>!x.is_published).map(mapDoc):[];}let {data:cs}=await db.from('collections').select('id,name,description,parent_id').order('name');collections=(cs||[]).map(x=>({...x,parentId:x.parent_id||null}));await profesorado.loadData();if(hasRole('admin')){const {data:ud,error:ue}=await db.functions.invoke('admin-users',{body:{action:'list'}});if(ue){users=[];let detail=ue.message||'Error desconocido';try{const payload=await ue.context?.json?.();if(payload?.error)detail=payload.error}catch{}toast('No se pudo cargar la lista de usuarios: '+detail)}else users=ud?.users||[]}else users=[];
 const {data:benefitData,error:benefitError}=await db.from('benefit_requests').select('id,user_id,benefit_code,status,first_name,last_name,program,other_program,contact_email,hardware_code,private_activation_url,delivery_filename,delivery_size,delivery_content_type,created_at,updated_at').order('updated_at',{ascending:false});
 if(benefitError){benefitRequests=[];console.warn('No se pudieron cargar las solicitudes de beneficios:',benefitError.message)}
 else benefitRequests=benefitData||[];
 notifications=[];await refreshNotifications();
 render();void checkAccountAccess();
  const pendingDocument=new URLSearchParams(window.location.search).get('open');
  if(pendingDocument){
    const cleanUrl=new URL(window.location.href);cleanUrl.searchParams.delete('open');
    window.history.replaceState({},'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
    if(books.some(x=>x.id===pendingDocument)||pendingDocs.some(x=>x.id===pendingDocument))setTimeout(()=>openBook(pendingDocument),0);
    else setTimeout(()=>toast('El documento solicitado no está disponible para esta cuenta.'),0);
  }
}
function defaultAccountAccessMessage(status,message){
 const custom=String(message||'').trim();
 if(custom)return custom;
 return status==='paused'
  ?'Tu cuenta está pausada temporalmente. Comunicate con la administración de la biblioteca para obtener más información.'
  :'Tu cuenta se encuentra suspendida. Comunicate con la administración de la biblioteca para obtener más información.';
}
async function endBlockedSession(message){
 me=null;role='student';books=[];pendingDocs=[];users=[];collections=[];
 try{
  const {error}=await db.auth.signOut({scope:'global'});
  if(error)await db.auth.signOut({scope:'local'});
 }catch{
  try{await db.auth.signOut({scope:'local'})}catch{}
 }
 login(message||'Tu cuenta no tiene acceso activo a la biblioteca.');
}
async function checkAccountAccess(){
 if(!live||!me?.id||accountAccessCheckRunning)return;
 accountAccessCheckRunning=true;
 try{
  const {data:profile,error}=await db.from('profiles').select('status,access_message').eq('id',me.id).maybeSingle();
  if(error)return;
  if(!profile)return endBlockedSession('Tu cuenta ya no está disponible. Volvé a iniciar sesión.');
  if(profile.status!=='active')return endBlockedSession(defaultAccountAccessMessage(profile.status,profile.access_message));
  const {data:sessionActive,error:sessionError}=await db.rpc('is_current_session_active');
  if(!sessionError&&sessionActive!==true)return endBlockedSession('Tu sesión fue revocada. Volvé a iniciar sesión.');
 }catch(error){
  console.debug('No se pudo comprobar el estado de la cuenta:',error?.message||error);
 }finally{
  accountAccessCheckRunning=false;
 }
}
function nav(p,t){return '<button class="nav '+(page===p?'active':'')+'" data-page="'+p+'">'+t+'</button>'}
function card(b){
 const tags=Array.isArray(b.tags)?b.tags:[];
 const tagMarkup=tags.length?'<div class="book-tags-wrap"><button class="tags-toggle" type="button" data-tags-toggle aria-expanded="false" title="Mostrar etiquetas">⌑ Etiquetas</button><div class="book-tags" hidden>'+tags.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div></div>':'';
 return '<article class="book book-perlego '+(viewMode==='list'?'book-list-item':'')+'"><div class="book-cover-shell"><div class="book-cover-button" aria-label="Portada de '+esc(b.title)+'"><div class="cover cover-thumbnail" data-cover-id="'+esc(b.id)+'" data-cover-title="'+esc(b.title)+'" role="img" aria-label="Portada: '+esc(b.title)+'"><div class="cover-placeholder" aria-hidden="true"></div></div><div class="book-cover-actions book-cover-icon-actions"><button type="button" class="book-cover-action book-cover-action-detail" data-detail="'+esc(b.id)+'" title="Ver ficha" aria-label="Ver ficha bibliográfica">'+icon('file',20)+'</button><button type="button" class="book-cover-action book-cover-action-pdf" data-open="'+esc(b.id)+'" title="Leer documento" aria-label="Leer documento PDF">'+icon('eye',20)+'</button><button type="button" class="book-cover-action book-cover-action-download" data-download-book="'+esc(b.id)+'" title="Descargar PDF" aria-label="Descargar PDF">'+icon('download',20)+'</button></div></div><button class="fav book-favorite" data-fav="'+esc(b.id)+'" aria-label="'+(favs.has(b.id)?'Quitar de favoritos':'Agregar a favoritos')+'">'+(favs.has(b.id)?'♥':'♡')+'</button></div><div class="info book-tile-info"><button class="book-title-button" data-detail="'+esc(b.id)+'">'+esc(b.title)+'</button><p class="book-author">'+esc(b.author||'Autor no indicado')+'</p><div class="book-tile-actions">'+tagMarkup+(canManageCatalog()?'<button class="small-action" data-edit-book="'+esc(b.id)+'">Editar</button>':'')+(hasRole('admin')?'<button class="small-action danger" data-delete-book="'+esc(b.id)+'">Eliminar</button>':'')+'</div></div></article>';
}

async function toggleFavorite(documentId){
 const id=String(documentId||'');if(!id)return;
 if(!live||!me?.id){if(favs.has(id))favs.delete(id);else favs.add(id);render();return}
 if(favoriteMutations.has(id))return;favoriteMutations.add(id);
 const removing=favs.has(id);
 try{
  const result=removing?await db.from('user_favorites').delete().eq('user_id',me.id).eq('document_id',id):await db.from('user_favorites').insert({user_id:me.id,document_id:id});
  if(result.error)throw result.error;if(removing)favs.delete(id);else favs.add(id);render();
 }catch(error){toast('No se pudo actualizar el favorito: '+(error?.message||'error inesperado'))}
 finally{favoriteMutations.delete(id)}
}

function filtered(){
 const selectedCollection=collections.find(c=>c.id===filterCollection);
 const allowedCollectionIds=selectedCollection&&!selectedCollection.parentId?new Set(collections.filter(c=>c.parentId===selectedCollection.id).map(c=>c.id)):null;
 let out=books.filter(b=>{const collection=collections.find(x=>x.id===b.collectionId);const searchable=[b.title,b.author,(b.authors||[]).join(' '),b.category,(b.tags||[]).join(' '),b.description,b.publisher,b.isbn,collection?.name].join(' ');return (page!=='favorites'||favs.has(b.id))&&(!query||searchTermsMatch(searchable,query))&&(!filterCollection||(allowedCollectionIds?allowedCollectionIds.has(b.collectionId):b.collectionId===filterCollection))&&(!filterCategory||b.category===filterCategory)&&(!filterTags.size||(b.tags||[]).some(t=>filterTags.has(t)))});
 out.sort((a,b)=>{if(sortBy==='title'){const c=(a.title||'').localeCompare(b.title||'','es',{sensitivity:'base'});return sortDir==='asc'?c:-c}const av=sortBy==='year'?Number(a.year):Number(a.pageCount),bv=sortBy==='year'?Number(b.year):Number(b.pageCount),am=!Number.isFinite(av)||av<=0,bm=!Number.isFinite(bv)||bv<=0;if(am!==bm)return am?1:-1;const c=av-bv;return sortDir==='asc'?c:-c});
 return out
}

function installerWorkerBase(){return String(c.r2OverflowWorkerUrl||'').replace(/\/+$/,'')}
function installerSizeLabel(size){const bytes=Number(size)||0;return bytes>=1024*1024*1024?(bytes/1024/1024/1024).toFixed(2)+' GiB':(bytes/1024/1024).toFixed(1)+' MiB'}
const INSTALLER_EXTENSIONS=['.exe','.msi','.dmg','.pkg','.zip','.7z','.rar','.iso'];
function setInstallerSelection(files){selectedInstallerFiles=Array.from(files||[]);renderInstallerSelection()}
function renderInstallerSelection(){
 const list=document.querySelector('#installer-file-list'),button=document.querySelector('#installer-upload-submit');if(!list||!button)return;
 const total=selectedInstallerFiles.reduce((sum,file)=>sum+file.size,0);
 list.innerHTML=selectedInstallerFiles.length?'<div class="upload-selection-summary">'+selectedInstallerFiles.length+' archivo(s) · '+installerSizeLabel(total)+'</div>'+selectedInstallerFiles.map(file=>'<div class="upload-file-row"><span>'+esc(file.name)+'</span><small>'+installerSizeLabel(file.size)+'</small></div>').join(''):'<span class="muted">Todavía no seleccionaste instaladores.</span>';
 button.disabled=installerUploadInProgress||!selectedInstallerFiles.length;button.textContent=installerUploadInProgress?'Subiendo…':selectedInstallerFiles.length?'Subir '+selectedInstallerFiles.length+' instalador(es)':'Subir instaladores seleccionados';
 const input=document.querySelector('#installer-files');if(input)input.disabled=installerUploadInProgress;
}
function installersPage(){
 return '<div class="heading"><div><h1>Subir instaladores</h1><p>Almacenamiento privado de software en el bucket 2. Los archivos se envían directamente a R2.</p></div></div>'+
 '<form class="panel upload-panel" id="installer-form"><label class="upload-drop" id="installer-drop" for="installer-files"><strong>Elegí o arrastrá los instaladores</strong><span>Una sola transferencia por archivo · hasta 5 GiB por archivo</span><input id="installer-files" name="installers" type="file" accept=".exe,.msi,.dmg,.pkg,.zip,.7z,.rar,.iso" multiple></label>'+
 '<div id="installer-file-list" class="upload-file-list"><span class="muted">Todavía no seleccionaste instaladores.</span></div>'+
 '<section class="upload-stage-card"><span>DESTINO</span><h2>Guitar Pro 8</h2><p>Los archivos se guardan en <code>software/guitar-pro-8/</code> del bucket privado <code>biblioteca-digital-archivos-2</code>. No se publican ni aparecen en el catálogo de libros.</p></section>'+
 '<button class="primary" id="installer-upload-submit" type="submit" disabled>Subir instaladores seleccionados</button><div id="installer-results" class="upload-results" aria-live="polite"></div></form>'+
 '<section class="panel upload-panel"><div class="heading"><div><h2>Instaladores almacenados</h2><p>Archivos que ya están en el bucket 2.</p></div><button class="secondary" id="installer-refresh" type="button">Actualizar</button></div><div id="installer-list"><span class="muted">Consultando el bucket…</span></div></section>';
}
function putInstallerFile(uploadUrl,file,onProgress){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();xhr.open('PUT',uploadUrl,true);xhr.setRequestHeader('Content-Type','application/octet-stream');
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress?.(Math.round(event.loaded/event.total*100))};
  xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300)resolve(xhr.getResponseHeader('ETag'));else reject(new Error('R2 respondió HTTP '+xhr.status+'.'))};
  xhr.onerror=()=>reject(new Error('Se interrumpió la conexión con R2.'));xhr.onabort=()=>reject(new Error('La transferencia fue cancelada.'));xhr.send(file);
 });
}
async function installerApi(path,token,options={}){
 const base=installerWorkerBase();if(!base)throw new Error('Falta configurar el Worker del bucket 2.');
 const response=await fetch(base+path,{...options,headers:{Authorization:'Bearer '+token,...(options.headers||{})}});
 const payload=await response.json().catch(()=>({error:'Respuesta no válida del Worker.'}));if(!response.ok)throw new Error(payload.error||('HTTP '+response.status));return payload;
}
async function refreshInstallerList(){
 const list=document.querySelector('#installer-list');if(!list)return;list.innerHTML='<span class="muted">Consultando el bucket…</span>';
 try{
  const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('Tu sesión expiró. Iniciá sesión nuevamente.');
  const result=await installerApi('/installers/list',session.access_token),objects=result.objects||[];
  if(!objects.length){list.innerHTML='<span class="muted">Todavía no hay instaladores cargados.</span>';return}
  list.innerHTML=objects.map(object=>'<div class="upload-file-row installer-stored-row"><span><b>'+esc(object.filename)+'</b><small>'+installerSizeLabel(object.size)+' · '+(object.uploaded?new Date(object.uploaded).toLocaleString('es-AR'):'fecha no disponible')+'</small></span><span class="installer-row-actions"><button class="small-action" type="button" data-installer-download="'+esc(object.key)+'">Descargar</button><button class="small-action danger" type="button" data-installer-delete="'+esc(object.key)+'">Eliminar</button></span></div>').join('');
  list.querySelectorAll('[data-installer-download]').forEach(button=>button.onclick=async()=>{
   const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
   try{const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('Tu sesión expiró.');const result=await installerApi('/installers/download?key='+encodeURIComponent(button.dataset.installerDownload),session.access_token);if(tab)tab.location.href=result.url;else window.location.href=result.url}
   catch(error){if(tab)tab.close();toast('No se pudo preparar la descarga: '+(error?.message||'error'))}
  });
  list.querySelectorAll('[data-installer-delete]').forEach(button=>button.onclick=async()=>{
   const filename=button.dataset.installerDelete.split('/').pop();if(!window.confirm('¿Eliminar '+filename+' del bucket 2?'))return;button.disabled=true;
   try{const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('Tu sesión expiró.');await installerApi('/installers/delete',session.access_token,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:button.dataset.installerDelete})});await refreshInstallerList();toast('Instalador eliminado.')}
   catch(error){button.disabled=false;toast('No se pudo eliminar: '+(error?.message||'error'))}
  });
 }catch(error){list.innerHTML='<span class="muted">No se pudo consultar el bucket: '+esc(error?.message||'error')+'</span>'}
}
async function uploadInstallers(event){
 event.preventDefault();if(!hasRole('admin')||!live)return toast('Solo el administrador puede cargar instaladores.');
 const files=[...selectedInstallerFiles];if(!files.length)return toast('Seleccioná al menos un instalador.');
 const invalid=files.find(file=>!INSTALLER_EXTENSIONS.some(ext=>file.name.toLowerCase().endsWith(ext))||file.size<1||file.size>5*1024*1024*1024);
 if(invalid)return toast('Revisá "'+invalid.name+'": formato no admitido o supera 5 GiB.');
 const {data:{session}}=await db.auth.getSession();if(!session?.access_token)return login('Tu sesión expiró. Iniciá sesión nuevamente.');
 const form=event.currentTarget,results=form.querySelector('#installer-results');installerUploadInProgress=true;renderInstallerSelection();
 results.innerHTML=files.map((file,index)=>'<div class="upload-result" data-installer-row="'+index+'"><div><strong>'+esc(file.name)+'</strong><span class="upload-result-status">En cola</span></div><progress max="100" value="0"></progress></div>').join('');
 let cursor=0,success=0,failed=0;
 const processFile=async()=>{while(true){
  const index=cursor++;if(index>=files.length)return;const file=files[index],row=results.querySelector('[data-installer-row="'+index+'"]'),status=row.querySelector('.upload-result-status'),progress=row.querySelector('progress');
  try{
   status.textContent='Solicitando carga segura…';
   const ticket=await installerApi('/installers/presign',session.access_token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:file.name,fileSize:file.size})});
   status.textContent='Subiendo directamente a R2 · 0%';await putInstallerFile(ticket.uploadUrl,file,p=>{progress.value=p;status.textContent='Subiendo directamente a R2 · '+p+'%'});
   status.textContent='Verificando archivo en R2…';await installerApi('/installers/complete',session.access_token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:ticket.key,fileSize:file.size})});
   progress.value=100;status.textContent='Guardado en el bucket 2';row.classList.add('upload-result-success');success++;
  }catch(error){status.textContent='Error · '+(error?.message||'No se pudo guardar');row.classList.add('upload-result-error');failed++}
 }};
 await Promise.all(Array.from({length:Math.min(2,files.length)},processFile));
 selectedInstallerFiles=[];form.reset();installerUploadInProgress=false;renderInstallerSelection();await refreshInstallerList();
 toast(success+' instalador(es) guardados'+(failed?' · '+failed+' error(es)':'')+'.');
}

function uploadPage(){
 return '<div class="heading"><div><h1>Subir PDFs</h1><p>Incorporá varios documentos en una misma tanda. Primero se guardan de forma privada y después se procesa su ficha.</p></div></div><form class="panel upload-panel" id="upload-form"><label class="upload-drop" id="upload-drop" for="upload-files"><strong>Elegí o arrastrá varios archivos PDF</strong><span>Sin límite artificial de archivos por tanda · 2 GiB por archivo</span><input id="upload-files" name="files" type="file" accept=".pdf,application/pdf" multiple></label><div id="upload-file-list" class="upload-file-list"><span class="muted">Todavía no seleccionaste archivos.</span></div><div class="upload-stage-grid"><section class="upload-stage-card"><span>ETAPA 1</span><h2>Guardar los documentos</h2><p>Los PDFs se suben a R2 y se registran como borradores privados. La subida procesa hasta 3 archivos simultáneamente.</p></section><section class="upload-stage-card"><span>ETAPA 2</span><h2>Identificar y revisar</h2><p>Se extraen datos del documento y se consultan catálogos bibliográficos. Las coincidencias dudosas quedan pendientes de revisión antes de publicarse.</p></section></div><details class="upload-technical-details"><summary>Cómo se identifican los documentos y qué fuentes se consultan</summary><div><p>Al terminar la carga, se inspeccionan las primeras 10 y las últimas 10 páginas del PDF (si tiene menos de 20, se examinan todas). Se extrae texto y se buscan identificadores y líneas repetidas en encabezados y pies; no se ejecuta OCR. El análisis se puede interrumpir y reanudar desde Administrar libros. Los PDFs ya guardados permanecen disponibles aunque falle el análisis.</p><p>Para códigos editoriales BA y MEL se consulta primero el buscador oficial de Ediciones Melos. Cada ficha se valida por coincidencia exacta del campo Cod y se recuperan autor/marca, instrumento, etiquetas, colaboradores, código de barras y atributos adicionales (país, medidas, letra-precio, accesorios y páginas de la edición). Los códigos de barras solo se incorporan como ISBN o ISMN si superan la validación correspondiente.</p><p>Si Melos no devuelve un producto exacto, se prueban RISM e IMSLP; WorldCat queda disponible como búsqueda complementaria. Para libros se consulta primero ISBNLab y, si no devuelve una ficha, se prueban Google Books y Open Library. Para DOI/ISSN se consulta Crossref. Las coincidencias se puntúan y las dudosas quedan para revisión; también se generan etiquetas a partir de materias y datos extraídos. Una ficha que alcance 100/100 se publica automáticamente; las demás quedan como borrador para revisión en Administrar libros. Los archivos escaneados sin texto pueden necesitar corrección manual.</p><p>La detección de duplicados usa la huella SHA-256 para identificar PDFs idénticos. Coincidencias de ISBN, código editorial, título o autor pueden indicar una misma obra o edición, pero no se consideran por sí solas un archivo duplicado.</p></div></details><button class="primary" id="upload-submit" type="submit" disabled>Subir PDFs seleccionados</button><div id="upload-results" class="upload-results" aria-live="polite"></div></form>';
}
function setUploadSelection(files,{syncInput=false}={}){const next=Array.from(files||[]);if(syncInput){const input=document.querySelector('#upload-files');if(input&&typeof DataTransfer!=='undefined'){try{const transfer=new DataTransfer();next.forEach(file=>transfer.items.add(file));input.files=transfer.files}catch(error){console.warn('No se pudo sincronizar la lista arrastrada con el selector:',error)}}}selectedFiles=next;renderUploadSelection()}
function renderUploadSelection(){
  const list=document.querySelector('#upload-file-list'),button=document.querySelector('#upload-submit');
  if(!list||!button)return;
  const total=selectedFiles.reduce((n,f)=>n+f.size,0);
  list.innerHTML=selectedFiles.length?'<div class="upload-selection-summary">'+selectedFiles.length+' archivo(s) · '+(total/1024/1024).toFixed(1)+' MiB</div>'+selectedFiles.map((f,i)=>'<div class="upload-file-row"><span>'+esc(f.name)+'</span><small>'+Math.ceil(f.size/1024)+' KiB</small></div>').join(''):'<span class="muted">Todavía no seleccionaste archivos.</span>';
  button.disabled=uploadInProgress||!selectedFiles.length;
  button.textContent=uploadInProgress?'Procesando tanda…':selectedFiles.length?'Subir '+selectedFiles.length+' PDF(s)':'Subir PDFs seleccionados';
  const input=document.querySelector('#upload-files');if(input)input.disabled=uploadInProgress;
}
async function fingerprintFile(file,onProgress){
  const chunkSize=16*1024*1024,parts=[];
  for(let offset=0;offset<file.size;offset+=chunkSize){
    const bytes=await file.slice(offset,Math.min(offset+chunkSize,file.size)).arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    parts.push(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
    onProgress?.(Math.round(Math.min(offset+chunkSize,file.size)/file.size*100));
  }
  const canonical='MiBibliotecaDigital:file-fingerprint:v1:'+file.size+':'+chunkSize+':'+parts.join('');
  const finalDigest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(finalDigest),b=>b.toString(16).padStart(2,'0')).join('');
}
async function fingerprintResponseStream(response,expectedSize){
  if(!response.ok||!response.body)throw new Error('No se pudo leer un PDF existente para verificar duplicados.');
  const chunkSize=16*1024*1024,buffer=new Uint8Array(chunkSize),parts=[];
  const reader=response.body.getReader();let position=0,total=0;
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      let offset=0;total+=value.byteLength;
      while(offset<value.byteLength){
        const count=Math.min(chunkSize-position,value.byteLength-offset);
        buffer.set(value.subarray(offset,offset+count),position);
        position+=count;offset+=count;
        if(position===chunkSize){
          const digest=await crypto.subtle.digest('SHA-256',buffer);
          parts.push(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
          position=0;
        }
      }
    }
  }finally{reader.releaseLock()}
  if(total!==expectedSize)throw new Error('La lectura del PDF existente no coincide con su tamaño registrado.');
  if(position){
    const digest=await crypto.subtle.digest('SHA-256',buffer.slice(0,position));
    parts.push(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
  }
  const canonical='MiBibliotecaDigital:file-fingerprint:v1:'+total+':'+chunkSize+':'+parts.join('');
  const finalDigest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(finalDigest),b=>b.toString(16).padStart(2,'0')).join('');
}
async function ensureLibraryFingerprintIndex(token,onProgress){
  const {data:missing,error}=await db.from('documents')
    .select('id,title,size_bytes')
    .eq('provider','r2')
    .is('file_fingerprint',null)
    .order('created_at',{ascending:true});
  if(error)throw error;
  const docs=missing||[];
  for(let i=0;i<docs.length;i++){
    const doc=docs[i];
    onProgress?.(doc,i+1,docs.length,0);
    const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
    const response=await fetch(base+'/pdf/'+encodeURIComponent(doc.id),{headers:{Authorization:'Bearer '+token}});
    const fingerprint=await fingerprintResponseStream(response,Number(doc.size_bytes));
    const {error:updateError}=await db.from('documents').update({file_fingerprint:fingerprint}).eq('id',doc.id);
    if(updateError)throw updateError;
    onProgress?.(doc,i+1,docs.length,100);
  }
  return docs.length;
}
async function findExactDuplicates(fingerprint){
  const {data,error}=await db.from('documents').select('id,title,authors,isbn,is_published,file_fingerprint')
    .eq('file_fingerprint',fingerprint).limit(10);
  if(error)throw error;
  return data||[];
}
function askDuplicateChoice(file,matches){
  return new Promise(resolve=>{
    const modal=document.createElement('div');modal.className='modal-bg';
    modal.innerHTML='<section class="modal duplicate-modal"><header><b>PDF posiblemente duplicado</b><button id="duplicate-close" type="button">Cerrar ×</button></header><p>Ya existe '+(matches.length===1?'un documento':'documentos')+' con exactamente los mismos bytes que <b>'+esc(file.name)+'</b>:</p><ul>'+matches.map(x=>'<li>'+esc(x.title||'Sin título')+'</li>').join('')+'</ul><p class="muted">Puede ser una copia accidental o una versión que querés conservar por separado.</p><div class="metadata-actions"><button class="secondary" id="duplicate-skip" type="button">Omitir este PDF</button><button class="primary" id="duplicate-continue" type="button">Subir igualmente como libro diferente</button></div></section>';
    document.body.append(modal);
    const finish=value=>{modal.remove();resolve(value)};
    modal.querySelector('#duplicate-close').onclick=()=>finish(false);
    modal.querySelector('#duplicate-skip').onclick=()=>finish(false);
    modal.querySelector('#duplicate-continue').onclick=()=>finish(true);
    modal.onclick=e=>{if(e.target===modal)finish(false)};
  });
}
async function uploadOneFile(file,token,onProgress,fileFingerprint){
  const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
  const auth={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  let upload=null;
  const abort=async()=>{
    if(!upload)return null;
    const url=new URL(base+'/upload/abort');
    url.searchParams.set('key',upload.key);
    url.searchParams.set('uploadId',upload.uploadId);
    url.searchParams.set('documentId',upload.documentId);
    try{
      const response=await fetch(url,{method:'DELETE',headers:{Authorization:'Bearer '+token}});
      return response.ok?await response.json().catch(()=>null):null;
    }catch{return null}
  };
  try{
    const start=await fetch(base+'/upload/start',{
      method:'POST',headers:{...auth,'X-File-Size':String(file.size)},
      body:JSON.stringify({fileSize:file.size,fileName:file.name.slice(0,255),fileFingerprint})
    });
    if(!start.ok)throw new Error((await start.text())||'No se pudo iniciar la carga.');
    upload=await start.json();
    if(!upload?.key||!upload?.uploadId||!Number(upload.partSize))
      throw new Error('El servidor devolvió datos de carga incompletos.');
    const parts=[];let offset=0,partNumber=1;
    while(offset<file.size){
      const end=Math.min(offset+upload.partSize,file.size),chunk=file.slice(offset,end);
      const url=new URL(base+'/upload/part');
      url.searchParams.set('key',upload.key);
      url.searchParams.set('uploadId',upload.uploadId);
      url.searchParams.set('partNumber',String(partNumber));
      const response=await fetch(url,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/octet-stream'},body:chunk});
      if(!response.ok)throw new Error((await response.text())||'Falló el fragmento '+partNumber+'.');
      parts.push(await response.json());offset=end;partNumber++;
      onProgress?.(Math.round(offset/file.size*100));
    }
    const completionBody=upload.documentId
      ?{key:upload.key,uploadId:upload.uploadId,documentId:upload.documentId,parts,fileSize:file.size,fileName:file.name.slice(0,255),fileFingerprint}
      :{key:upload.key,uploadId:upload.uploadId,parts,fileSize:file.size,fileName:file.name.slice(0,255),fileFingerprint};
    const complete=await fetch(base+'/upload/complete',{method:'POST',headers:auth,body:JSON.stringify(completionBody)});
    if(!complete.ok)throw new Error((await complete.text())||'No se pudo finalizar la carga.');
    const result=await complete.json();upload=null;
    const savedId=result.documentId||result.document?.id;
    if(!savedId)throw new Error('La pasarela no confirmó el registro del PDF.');
    return {id:savedId,title:file.name,catalogueSynced:result.catalogueSynced!==false};
  }catch(error){
    const recovered=await abort();
    if(recovered?.stored&&recovered?.documentId)
      return {id:recovered.documentId,title:file.name,catalogueSynced:recovered.catalogueSynced!==false};
    throw error;
  }
}
function askBibliographicDuplicateChoice(file,matches){
  return new Promise(resolve=>{
    const modal=document.createElement('div');modal.className='modal-bg';
    modal.innerHTML='<section class="modal duplicate-modal"><header><b>Coincidencia bibliográfica</b><button id="bib-duplicate-close" type="button">Cerrar ×</button></header><p>El análisis encontró un libro existente que podría ser el mismo que <b>'+esc(file.name)+'</b>:</p><ul>'+matches.map(x=>'<li><b>'+esc(x.title||'Sin título')+'</b> · '+esc((x.authors||[]).join(', ')||'Autor sin identificar')+' · ISBN '+esc(x.isbn||'—')+'</li>').join('')+'</ul><p class="muted">El nuevo PDF quedó como borrador privado. Podés descartarlo o conservarlo como una edición/versión independiente.</p><div class="metadata-actions"><button class="secondary" id="bib-duplicate-skip" type="button">Descartar esta copia</button><button class="primary" id="bib-duplicate-keep" type="button">Conservar como libro diferente</button></div></section>';
    document.body.append(modal);
    const finish=value=>{modal.remove();resolve(value)};
    modal.querySelector('#bib-duplicate-close').onclick=()=>finish(false);
    modal.querySelector('#bib-duplicate-skip').onclick=()=>finish(false);
    modal.querySelector('#bib-duplicate-keep').onclick=()=>finish(true);
    modal.onclick=e=>{if(e.target===modal)finish(false)};
  });
}
async function discardUploadedDraft(id,token){
  const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
  const response=await fetch(base+'/document/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+token}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'No se pudo descartar el duplicado.');
}
function normalizedBookText(value){
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
function searchTermsMatch(value,queryValue){
  const terms=normalizedBookText(queryValue).split(' ').filter(Boolean);
  if(!terms.length)return true;
  const haystack=normalizedBookText(value);
  return terms.every(term=>haystack.includes(term));
 }
 function bookDuplicateMatch(book,all){
  // A bibliographic identity identifies a work or edition, not necessarily the same PDF.
  // Only an identical SHA-256 file fingerprint is sufficient to classify a true duplicate.
  const fingerprint=String(book.fileFingerprint||book.file_fingerprint||'').toLowerCase();
  if(!/^[0-9a-f]{64}$/.test(fingerprint))return null;
  return all.find(other=>{
    if(other.id===book.id)return false;
    const otherFingerprint=String(other.fileFingerprint||other.file_fingerprint||'').toLowerCase();
    return otherFingerprint===fingerprint;
  })||null;
}
function uploadStatusLabel(status){
  if(status==='uploading')return 'Carga en curso';
  if(status==='failed')return 'Carga incompleta';
  return 'PDF guardado';
}
function metadataStatusLabel(status){
  if(status==='processing')return 'Analizando';
  if(status==='complete')return 'Completo';
  if(status==='partial')return 'Parcial · revisar';
  if(status==='error')return 'Error · reintentar';
  return 'Pendiente';
}
async function loadLibraryFingerprintMap(){
  const map=new Map();let offset=0;
  while(true){
    const {data,error}=await db.from('documents')
      .select('id,title,authors,isbn,file_fingerprint')
      .not('file_fingerprint','is',null)
      .range(offset,offset+999);
    if(error)throw error;
    const rows=data||[];
    for(const row of rows){
      if(!row.file_fingerprint)continue;
      if(!map.has(row.file_fingerprint))map.set(row.file_fingerprint,[]);
      map.get(row.file_fingerprint).push(row);
    }
    if(rows.length<1000)break;
    offset+=1000;
  }
  return map;
}

function bookManagementRows(search='',status=bookAdminStatus){
  const all=[...books,...pendingDocs],q=normalizedBookText(search);
  const rows=all.filter(b=>{
    const published=books.some(x=>x.id===b.id);
    const hasMetadataIssue=!b.metadataReviewed&&(['error','partial'].includes(b.metadataStatus)||!!b.metadataError);
    const awaitsMetadata=b.provider==='r2'&&!b.metadataReviewed&&['pending','processing','partial','error'].includes(b.metadataStatus);
    if(status==='published'&&!published)return false;
    if(status==='draft'&&published)return false;
    if(status==='pending-meta'&&!awaitsMetadata)return false;
    if(status==='metadata-issues'&&!hasMetadataIssue)return false;
    const hay=normalizedBookText([b.title,(b.authors||[]).join(' '),b.isbn,b.publisher,b.category,(b.tags||[]).join(' '),b.description].join(' '));
    return !q||hay.includes(q);
  });
  if(!rows.length)return '<tr><td colspan="9" class="empty-state">No hay libros que coincidan con este filtro.</td></tr>';
  return rows.map(b=>{
    const published=books.some(x=>x.id===b.id),collection=collections.find(x=>x.id===b.collectionId);
    const duplicate=bookDuplicateMatch(b,all),loadLabel=uploadStatusLabel(b.uploadStatus);
    const metaLabel=metadataStatusLabel(b.metadataStatus),matchLabel=metadataMatchLabel(b.metadataMatchStatus,b.metadataConfidence);
    const authorText=(b.authors||[]).join(', ')||'Autor sin identificar';
    return '<tr data-book-id="'+esc(b.id)+'"><td class="select-cell"><input type="checkbox" data-select-book="'+esc(b.id)+'" aria-label="Seleccionar '+esc(b.title)+'" '+(selectedBookIds.has(b.id)?'checked':'')+'></td><td class="book-title-cell"><span class="row-title" title="'+esc(b.title)+'">'+esc(b.title)+'</span><span class="row-author" title="'+esc(authorText)+'"> · '+esc(authorText)+'</span>'+(duplicate?'<span class="duplicate-warning" title="Posible duplicado de: '+esc(duplicate.title)+'">Duplicado</span>':'')+'</td><td class="nowrap-cell">'+esc(b.isbn||'—')+'</td><td class="nowrap-cell">'+esc(collection?.name||'—')+'</td><td class="nowrap-cell">'+(published?'<span class="pending-tag published-tag">Publicado</span>':'<span class="pending-tag">Borrador</span>')+'</td><td class="nowrap-cell"><span class="pending-tag">'+esc(loadLabel)+'</span></td><td class="metadata-compact-cell"><span class="pending-tag metadata-state">'+esc(metaLabel)+'</span><span class="row-meta-detail" title="'+esc(b.metadataError||matchLabel)+'">'+esc(matchLabel)+'</span></td><td class="nowrap-cell"><span class="row-kind">'+esc(metadataKindLabel(b.documentKind))+'</span><span class="row-category"> · '+esc(b.category||'General')+'</span></td><td class="row-actions"><button class="small-action" data-edit-doc="'+esc(b.id)+'">Editar</button>'+(b.uploadStatus==='stored'?'<button class="small-action" data-open="'+esc(b.id)+'">Abrir PDF</button>':'')+'<button class="small-action danger" data-delete-book="'+esc(b.id)+'">Eliminar</button></td></tr>';
  }).join('');
}
function booksPage(){
  const all=[...books,...pendingDocs];
  const pendingMetadata=all.filter(b=>b.provider==='r2'&&!b.metadataReviewed&&['pending','processing','partial','error'].includes(b.metadataStatus)).length;
  const reanalyzeMetadata=all.filter(b=>b.provider==='r2'&&!b.metadataReviewed&&b.uploadStatus==='stored').length;
  const unfinishedUploads=all.filter(b=>b.provider==='r2'&&b.uploadStatus!=='stored').length;
  const metadataIssues=all.filter(b=>!b.metadataReviewed&&(['error','partial'].includes(b.metadataStatus)||!!b.metadataError)).length;
  const queueText=metadataInProgress?'Metadatos: '+metadataQueueProgress.done+'/'+metadataQueueProgress.total+' · errores: '+metadataQueueProgress.failed:(pendingMetadata?pendingMetadata+' ficha(s) pendientes de análisis':'No hay metadatos pendientes');
  const filters=[['all','Todos',all.length],['published','Publicados',books.length],['draft','Borradores privados',pendingDocs.length],['pending-meta','Pendientes de identificación',pendingMetadata],['metadata-issues','Con errores de metadatos',metadataIssues]];
  const quickFilters=filters.map(([id,label,count])=>'<button type="button" class="admin-filter-card '+(bookAdminStatus===id?'active':'')+'" data-admin-filter="'+id+'"><span>'+label+'</span><b>'+count+'</b></button>').join('');
  return '<div class="heading"><div><h1>Administrar libros</h1><p>Revisá las fichas, identificá documentos pendientes y controlá el estado de publicación.</p></div></div><div class="admin-filter-grid">'+quickFilters+'</div><details class="admin-tools-panel"><summary>Herramientas técnicas y recuperación de archivos</summary><div class="admin-tools-content"><div class="books-admin-actions"><button class="secondary" id="reconcile-storage">Reconciliar R2 / recuperar nombres</button><button class="secondary" id="recover-local-filenames">Recuperar nombres desde carpeta local</button><input id="filename-source-folder" type="file" accept=".pdf,application/pdf" webkitdirectory directory multiple hidden><span id="filename-recovery-status" class="muted" aria-live="polite"></span><button class="primary" id="run-metadata" '+(metadataInProgress||!pendingMetadata?'disabled':'')+'>Identificar pendientes ('+pendingMetadata+')</button><button class="secondary" id="rebuild-metadata" '+(metadataInProgress||!reanalyzeMetadata?'disabled':'')+'>Identificar y revisar todos ('+reanalyzeMetadata+')</button><button class="secondary" id="stop-metadata" '+(metadataInProgress?'':'disabled')+'>Detener análisis</button></div><div class="thumbnail-batch-admin"><div><b>Miniaturas de portada</b><span>Genera las miniaturas que todavía no están almacenadas.</span></div><button class="secondary" id="generate-thumbnails" '+(thumbnailBatchRunning?'disabled':'')+'>Generar miniaturas faltantes</button><progress id="thumbnail-batch-progress" value="0" max="1" style="width:100%;height:8px"></progress><span class="muted" id="thumbnail-batch-status" aria-live="polite">'+(thumbnailBatchRunning?'Procesamiento en curso…':'Consulta has_thumbnail=false y genera sólo las miniaturas pendientes.')+'</span></div></div></details><div class="metadata-queue-status" id="metadata-queue-status" aria-live="polite">'+esc(queueText)+'</div>'+(unfinishedUploads?'<p class="notice">Hay '+unfinishedUploads+' carga(s) incompleta(s). Podés revisar y eliminar los registros que no tengan PDF completo.</p>':'')+'<div class="catalog-controls books-admin-controls"><label>Buscar<input id="book-admin-search" type="search" placeholder="Título, autor, ISBN o tema"></label><label>Mostrar<select id="book-admin-status"><option value="all" '+(bookAdminStatus==='all'?'selected':'')+'>Todos</option><option value="published" '+(bookAdminStatus==='published'?'selected':'')+'>Publicados</option><option value="draft" '+(bookAdminStatus==='draft'?'selected':'')+'>Borradores privados</option><option value="pending-meta" '+(bookAdminStatus==='pending-meta'?'selected':'')+'>Pendientes de identificación</option><option value="metadata-issues" '+(bookAdminStatus==='metadata-issues'?'selected':'')+'>Con errores de metadatos</option></select></label></div><div class="bulk-selection-bar" id="bulk-selection-bar"><span id="bulk-selection-count">0 seleccionados</span><div><button class="secondary" id="analyze-selected-books" disabled>Analizar seleccionados</button><button class="danger-button" id="delete-selected-books" disabled>Eliminar seleccionados</button><button class="secondary" id="clear-book-selection" disabled>Limpiar selección</button></div></div><div class="panel books-admin-table-panel"><table class="pending-table books-admin-table"><thead><tr><th class="select-cell"><input type="checkbox" id="select-visible-books" aria-label="Seleccionar los libros visibles"></th><th>Libro / Autor</th><th>ISBN</th><th>Colección</th><th>Catálogo</th><th>Subida</th><th>Metadatos</th><th>Tipo / categoría</th><th>Acciones</th></tr></thead><tbody id="book-admin-rows">'+bookManagementRows('',bookAdminStatus)+'</tbody></table></div><p class="footnote">Las coincidencias bibliográficas se marcan como advertencia: confirmá que sean realmente el mismo libro antes de borrar o publicar.</p>';
}
function updateAdminQuickFilters(){
 document.querySelectorAll('[data-admin-filter]').forEach(button=>button.classList.toggle('active',button.dataset.adminFilter===bookAdminStatus));
}
function refreshMetadataQueueBanner(){
  const status=document.querySelector('#metadata-queue-status');
  if(status)status.textContent=metadataInProgress?'Metadatos: '+metadataQueueProgress.done+'/'+metadataQueueProgress.total+' · errores: '+metadataQueueProgress.failed:(metadataQueueProgress.total?'Análisis finalizado · '+metadataQueueProgress.done+'/'+metadataQueueProgress.total+' · errores: '+metadataQueueProgress.failed:'');
}

function updateBookSelectionUI(){
  const count=selectedBookIds.size,visible=[...document.querySelectorAll('#book-admin-rows [data-select-book]')];
  const header=document.querySelector('#select-visible-books');
  const selectedVisible=visible.filter(x=>x.checked).length;
  if(header){header.checked=visible.length>0&&selectedVisible===visible.length;header.indeterminate=selectedVisible>0&&selectedVisible<visible.length}
  const countLabel=document.querySelector('#bulk-selection-count');
  if(countLabel){const visibleIds=new Set(visible.map(x=>x.dataset.selectBook)),hidden=[...selectedBookIds].filter(id=>!visibleIds.has(id)).length;countLabel.textContent=count+' seleccionado(s)'+(hidden?' · '+hidden+' fuera del filtro':'')}
  const canAct=count>0&&hasRole('admin')&&!metadataInProgress;
  const analyze=document.querySelector('#analyze-selected-books'),remove=document.querySelector('#delete-selected-books'),clear=document.querySelector('#clear-book-selection');
  if(analyze)analyze.disabled=!canAct;
  if(remove)remove.disabled=!canAct;
  if(clear)clear.disabled=count===0;
}
function bindBookManagement(){
  const search=document.querySelector('#book-admin-search'),status=document.querySelector('#book-admin-status'),body=document.querySelector('#book-admin-rows');
  const bindActions=()=>{
    body?.querySelectorAll('[data-edit-doc]').forEach(x=>x.onclick=()=>editDocumentMetadata(x.dataset.editDoc));
    body?.querySelectorAll('[data-delete-book]').forEach(x=>x.onclick=()=>deleteDocument(x.dataset.deleteBook));
    body?.querySelectorAll('[data-open]').forEach(x=>x.onclick=()=>openBook(x.dataset.open));
    body?.querySelectorAll('[data-select-book]').forEach(x=>x.onchange=()=>{
      if(x.checked)selectedBookIds.add(x.dataset.selectBook);else selectedBookIds.delete(x.dataset.selectBook);
      updateBookSelectionUI();
    });
  };
  const refresh=()=>{if(body){body.innerHTML=bookManagementRows(search?.value||'',bookAdminStatus);bindActions();updateBookSelectionUI()}updateAdminQuickFilters()};
  search?.addEventListener('input',refresh);status?.addEventListener('change',()=>{bookAdminStatus=status.value;refresh()});
  document.querySelectorAll('[data-admin-filter]').forEach(button=>button.onclick=()=>{bookAdminStatus=button.dataset.adminFilter||'all';if(status)status.value=bookAdminStatus;refresh()});
  document.querySelector('#select-visible-books')?.addEventListener('change',e=>{
    body?.querySelectorAll('[data-select-book]').forEach(x=>{
      x.checked=e.currentTarget.checked;
      if(x.checked)selectedBookIds.add(x.dataset.selectBook);else selectedBookIds.delete(x.dataset.selectBook);
    });
    updateBookSelectionUI();
  });
  document.querySelector('#clear-book-selection')?.addEventListener('click',()=>{
    selectedBookIds.clear();refresh();
  });
  document.querySelector('#analyze-selected-books')?.addEventListener('click',()=>{
    const all=[...books,...pendingDocs],chosen=all.filter(x=>selectedBookIds.has(x.id));
    const eligible=chosen.filter(x=>x.provider==='r2'&&x.uploadStatus==='stored'&&!x.metadataReviewed);
    if(!eligible.length)return toast('No hay documentos seleccionados que puedan analizarse.');
    if(eligible.length<chosen.length)toast((chosen.length-eligible.length)+' elemento(s) omitido(s): solo se analizan PDFs guardados y sin revisión manual.');
    void runMetadataQueue(eligible.map(x=>x.id),null,true);
  });
  document.querySelector('#delete-selected-books')?.addEventListener('click',()=>void deleteSelectedDocuments([...selectedBookIds]));
  document.querySelector('#run-metadata')?.addEventListener('click',()=>runMetadataQueue());
  document.querySelector('#rebuild-metadata')?.addEventListener('click',()=>runMetadataQueue(null,null,true));
  const localRecoverButton=document.querySelector('#recover-local-filenames'),folderInput=document.querySelector('#filename-source-folder');
  localRecoverButton?.addEventListener('click',()=>folderInput?.click());
  folderInput?.addEventListener('change',()=>{const selected=[...(folderInput.files||[])];folderInput.value='';void recoverOriginalFilenamesFromFolder(selected)});
  document.querySelector('#stop-metadata')?.addEventListener('click',()=>{metadataCancelRequested=true;toast('Se detendrá la cola al terminar los documentos que ya están en proceso.')});
  document.querySelector('#reconcile-storage')?.addEventListener('click',async()=>{
    const button=document.querySelector('#reconcile-storage');if(button)button.disabled=true;
    try{
      const result=await reconcileStorageFromWorker();
      toast(result.filenameRecoveryVersion===1?('Reconciliación: '+(result.recovered||0)+' PDF(s) recuperados, '+(result.completed||0)+' cargas verificadas, '+(result.filenamesRecovered||0)+' nombres originales recuperados'+(result.filenamesUnavailable?' · '+result.filenamesUnavailable+' nombres no disponibles':'')+'.'):'La pasarela todavía no publicó la recuperación de nombres. No se modificaron archivos; volvé a intentar cuando el Worker se actualice.');
      await loadUser(me);
    }catch(error){toast('No se pudo reconciliar R2: '+error.message);if(button)button.disabled=false}
  });
  bindActions();updateBookSelectionUI();
}

async function reconcileStorageFromWorker(tokenOverride=null){
  const {data:{session}}=await db.auth.getSession(),token=tokenOverride||session?.access_token;
  if(!token)throw new Error('Sesión vencida.');
  const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
  const response=await fetch(base+'/admin/reconcile-storage',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||data.message||'La pasarela no pudo recuperar los archivos.');
  return data;
}


async function recoverOriginalFilenamesFromFolder(files){
  if(!hasRole('admin')||!live)return toast('Solo el administrador puede recuperar nombres.');
  const pdfs=(files||[]).filter(f=>/\.pdf$/i.test(f.name)&&(f.type==='application/pdf'||!f.type));
  if(!pdfs.length)return toast('La carpeta seleccionada no contiene PDFs.');
  const button=document.querySelector('#recover-local-filenames'),status=document.querySelector('#filename-recovery-status');
  if(button)button.disabled=true;
  const show=(message)=>{if(status)status.textContent=message};
  try{
    show('Buscando coincidencias por tamaño…');
    const{data:rows,error}=await db.from('documents').select('id,size_bytes,file_fingerprint,original_filename')
      .eq('provider','r2').eq('upload_status','stored').not('file_fingerprint','is',null);
    if(error)throw error;
    const missing=(rows||[]).filter(x=>!String(x.original_filename||'').trim());
    const bySize=new Map();
    for(const row of missing){const size=Number(row.size_bytes);if(!bySize.has(size))bySize.set(size,[]);bySize.get(size).push(row)}
    let cursor=0,matched=0,checked=0,errors=0,skipped=0;
    const worker=async()=>{
      while(true){
        const index=cursor++;if(index>=pdfs.length)return;
        const file=pdfs[index],possible=bySize.get(file.size)||[];
        if(!possible.length){skipped++;checked++;show('Comparando '+checked+'/'+pdfs.length+' · '+matched+' nombre(s) recuperado(s)');continue}
        try{
          const fingerprint=await fingerprintFile(file);
          const matches=possible.filter(x=>x.file_fingerprint===fingerprint);
          if(matches.length){
            const{error:updateError}=await db.from('documents').update({original_filename:file.name}).in('id',matches.map(x=>x.id));
            if(updateError)throw updateError;
            for(const row of matches){row.original_filename=file.name}
            matched+=matches.length;
          }
        }catch(error){errors++;console.warn('Filename recovery failed for',file.name,error)}
        checked++;
        show('Comparando '+checked+'/'+pdfs.length+' · '+matched+' nombre(s) recuperado(s)');
      }
    };
    await Promise.all(Array.from({length:Math.min(2,pdfs.length)},worker));
    show('Finalizado · '+matched+' nombre(s) recuperado(s) · '+errors+' error(es)');
    toast('Recuperación local terminada: '+matched+' nombre(s) recuperado(s) de '+pdfs.length+' PDF(s) seleccionados.'+(errors?' · '+errors+' error(es)':'')+(skipped?' · '+skipped+' sin coincidencia por tamaño':'')+'. No se subió ningún archivo.');
    await loadUser(me);
  }catch(error){
    show('Error: '+(error?.message||'no se pudo recuperar'));
    toast('No se pudieron recuperar los nombres: '+(error?.message||'error inesperado'));
  }finally{
    if(button)button.disabled=false;
  }
}

async function runMetadataQueue(ids=null,tokenOverride=null,reprocessAll=false){
 if(metadataInProgress)return;
 const{data:{session}}=await db.auth.getSession(),token=tokenOverride||session?.access_token;if(!token)return toast('Tu sesión expiró. Inicia sesión nuevamente.');
 let request=db.from('documents').select('id,title,authors,publication_year,category,isbn,publisher,original_filename').eq('provider','r2').eq('metadata_reviewed',false).eq('upload_status','stored').order('created_at',{ascending:true}).limit(500);
 if(!reprocessAll)request=request.in('metadata_status',['pending','processing','partial','error']);if(Array.isArray(ids)&&ids.length)request=request.in('id',ids);
 const{data:documents,error}=await request;if(error)return toast('No se pudo cargar la cola de metadatos: '+error.message);const queue=documents||[];if(!queue.length)return toast('No hay PDFs pendientes para identificar.');
 metadataInProgress=true;metadataCancelRequested=false;metadataQueueProgress={done:0,total:queue.length,failed:0};updateBookSelectionUI();
 const stop=document.querySelector('#stop-metadata');if(stop)stop.disabled=false;
 const refresh=()=>{refreshMetadataQueueBanner();const s=document.querySelector('#stop-metadata');if(s)s.disabled=!metadataInProgress};refresh();
 const rowStatus=(id,message)=>document.querySelectorAll('[data-book-id="'+id+'"] .metadata-state').forEach(x=>x.textContent=message),allCandidates=[...books,...pendingDocs];let cursor=0;
 const worker=async()=>{while(true){if(metadataCancelRequested)return;const i=cursor++;if(i>=queue.length)return;const doc=queue[i];try{const{error:markError}=await db.from('documents').update({metadata_status:'processing',metadata_error:null,metadata_candidate:null,metadata_confidence:null,metadata_match_status:'unmatched'}).eq('id',doc.id);if(markError)throw markError;rowStatus(doc.id,'Identificando');await analyzeStoredDocument(doc.id,false,token,allCandidates)}catch(e){const message=String(e?.message||'Error de identificación').slice(0,500);await db.from('documents').update({metadata_status:'error',metadata_error:message}).eq('id',doc.id);metadataQueueProgress.failed++;rowStatus(doc.id,'Error · reintentar')}finally{metadataQueueProgress.done++;refresh()}}};
 await Promise.all(Array.from({length:Math.min(2,queue.length)},worker));
 const cancelled=metadataCancelRequested;metadataInProgress=false;metadataCancelRequested=false;refresh();updateBookSelectionUI();
 toast((cancelled?'Cola detenida':'Identificación terminada')+': '+metadataQueueProgress.done+'/'+metadataQueueProgress.total+' PDF(s) procesados · '+metadataQueueProgress.failed+' error(es).');
 if(me&&page==='books')await loadUser(me);
}

async function uploadMultiple(e){
  e.preventDefault();
  if(!hasRole('admin')||!live)return toast('Solo el administrador puede cargar documentos.');
  const files=[...selectedFiles];
  if(!files.length)return toast('Seleccioná al menos un PDF.');
  const invalid=files.find(f=>!/\.pdf$/i.test(f.name)||(f.type&&f.type!=='application/pdf')||f.size<100||f.size>2*1024*1024*1024);
  if(invalid)return toast('Revisá "'+invalid.name+'": debe ser un PDF válido de hasta 2 GiB.');
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)return login('Tu sesión expiró. Inicia sesión nuevamente.');
  if(!c.pdfGatewayUrl)return toast('Falta configurar el gateway PDF.');
  const form=e.currentTarget,results=form.querySelector('#upload-results');
  uploadInProgress=true;renderUploadSelection();
  results.innerHTML=files.map((f,i)=>'<div class="upload-result" data-upload-row="'+i+'"><div><strong>'+esc(f.name)+'</strong><span class="upload-result-status">En cola</span></div><progress max="100" value="0"></progress></div>').join('');
  let libraryFingerprints=new Map(),fingerprintCheckAvailable=true;
  try{await ensureLibraryFingerprintIndex(session.access_token,()=>{});libraryFingerprints=await loadLibraryFingerprintMap()}
  catch(error){fingerprintCheckAvailable=false;console.warn('Exact duplicate check skipped; uploads continue:',error);toast('No se pudo completar la verificación previa de duplicados. La subida continuará igualmente.');}
  const batchFingerprints=new Map();let promptChain=Promise.resolve(),cursor=0,success=0,failed=0,skipped=0;
  const uploaded=[];
  const processFile=async()=>{
    while(true){
      const i=cursor++;if(i>=files.length)return;
      const file=files[i],row=results.querySelector('[data-upload-row="'+i+'"]'),status=row.querySelector('.upload-result-status'),progress=row.querySelector('progress');
      try{
        let fileFingerprint=null;
        status.textContent='Archivo '+(i+1)+'/'+files.length+' · Calculando huella…';
        try{
          fileFingerprint=await fingerprintFile(file,p=>{progress.value=p;status.textContent='Archivo '+(i+1)+'/'+files.length+' · Verificando duplicados · '+p+'%'});
        }catch(hashError){console.warn('Fingerprint calculation failed; file will still be uploaded:',hashError);status.textContent='Huella no disponible · se subirá sin verificación exacta';}
        if(fileFingerprint){
          const matches=[...(fingerprintCheckAvailable?(libraryFingerprints.get(fileFingerprint)||[]):[]),...(batchFingerprints.get(fileFingerprint)||[])];
          if(!batchFingerprints.has(fileFingerprint))batchFingerprints.set(fileFingerprint,[]);
          batchFingerprints.get(fileFingerprint).push({title:file.name,authors:[]});
          if(matches.length){
            status.textContent='PDF posiblemente duplicado · esperando decisión';
            const decision=promptChain.then(()=>askDuplicateChoice(file,matches));
            promptChain=decision.catch(()=>false);
            const shouldUpload=await decision;
            if(!shouldUpload){status.textContent='Duplicado omitido';row.classList.add('upload-result-skipped');skipped++;continue;}
          }
        }
        status.textContent='Archivo '+(i+1)+'/'+files.length+' · Subiendo…';progress.value=0;
        const saved=await uploadOneFile(file,session.access_token,p=>{progress.value=p;status.textContent='Archivo '+(i+1)+'/'+files.length+' · Subiendo · '+p+'%'},fileFingerprint);
        if(!saved?.id)throw new Error('El Worker no confirmó el identificador del documento guardado.');
        uploaded.push({id:saved.id});
        progress.value=100;status.textContent=saved.catalogueSynced?'PDF guardado en la biblioteca · metadatos pendientes':'PDF guardado · sincronización de catálogo pendiente';
        row.classList.add('upload-result-success');success++;
      }catch(error){
        status.textContent='Error de subida · '+(error?.message||'No se pudo guardar');
        row.classList.add('upload-result-error');failed++;
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(3,files.length)},processFile));
  selectedFiles=[];form.reset();uploadInProgress=false;renderUploadSelection();
  page='books';query='';
  let recovered={recovered:0,completed:0};
  try{recovered=await reconcileStorageFromWorker(session.access_token)}catch(error){console.warn('Post-upload R2 reconciliation unavailable:',error);}
  await loadUser(me);
  toast(success+' PDF(s) guardados'+(skipped?' · '+skipped+' duplicado(s) omitido(s)':'')+(failed?' · '+failed+' error(es)':'')+(recovered.recovered?' · '+recovered.recovered+' PDF(s) recuperados de R2':'')+'.');
  if(success||recovered.recovered)void runMetadataQueue(null,session.access_token);
}
function pendingPage(){
  return '<div class="heading"><div><h1>Metadatos pendientes</h1><p>Los documentos de esta lista están guardados en privado y todavía no aparecen para los lectores.</p></div><span class="tag">'+pendingDocs.length+' pendientes</span></div><div class="notice metadata-help"><b>La ficha se analiza automáticamente</b><span>Se parte del nombre original del archivo y se inspeccionan hasta 18 páginas distribuidas por el PDF para extraer identificadores, números editoriales y datos bibliográficos. Se registran las fuentes consultadas y sus resultados. Las búsquedas por ISBN comienzan en ISBNLab y continúan con Google Books y Open Library cuando no aparece una ficha. Para búsquedas por número editorial, WorldCat ofrece una búsqueda pública por índice mn=; la consulta automática de su API requiere acceso OCLC. Son sugerencias: revisalas antes de publicar. Los PDFs escaneados sin capa de texto pueden necesitar OCR adicional.</span></div>'+(pendingDocs.length?'<div class="panel"><table class="pending-table"><tr><th>Documento (nombre provisional)</th><th>Tamaño</th><th>Estado</th><th></th></tr>'+pendingDocs.map(d=>'<tr><td>'+esc(d.title)+'</td><td>'+esc(d.size)+'</td><td><span class="pending-tag">Privado</span></td><td><button class="small-action" data-analyze-doc="'+esc(d.id)+'">Analizar PDF</button><button class="small-action" data-edit-doc="'+esc(d.id)+'">Editar ficha</button><button class="small-action" data-open="'+esc(d.id)+'">Vista previa</button><button class="small-action danger" data-delete-book="'+esc(d.id)+'">Eliminar</button></td></tr>').join('')+'</table>':'<div class="panel empty-state">No hay fichas pendientes. Cuando subas PDFs, aparecerán aquí.')+'</div>';
}

function editDocumentMetadata(id){
 const d=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);if(!d)return;
 const published=books.some(x=>x.id===id),candidate=d.metadataCandidate||null,m=document.createElement('div');m.className='modal-bg';
 const candidateIds=candidate?(candidate.identifierMatch?[candidate.identifierMatch]:metadataCandidateIdentifiers(candidate)).slice(0,3):[];
 const candidateIdText=candidateIds.map(x=>metadataIdentifierLabel(x.type)+': '+x.value).join(' · ')||'Sin identificadores compatibles';
 const evidence=d.metadataEvidence||{},detectedIds=(evidence.identifiers||candidate?.evidence?.identifiersFound||d.bibliographicIdentifiers||[]).map(x=>metadataIdentifierLabel(x.type)+': '+x.value);
 const repeatedSummary=(evidence.repeatedLines||candidate?.evidence?.repeatedLines||[]).slice(0,5).map(x=>x.text+' (págs. '+(x.pages||[]).join(', ')+')').join(' · ');
 const melosCatalog=evidence.melosCatalog||null;
 const melosRows=melosCatalog?[
  ['Autor/Marca',melosCatalog.author],['Instrumento',melosCatalog.instrument],['Cod',melosCatalog.code],
  ['Tags',melosCatalog.tagsText||((melosCatalog.tags||[]).join(' · '))],['Editorial',melosCatalog.publisher],
  ['Código de barras',melosCatalog.barcode],['Peso de envío',melosCatalog.shippingWeight],['Dimensiones',melosCatalog.dimensions],
  ...(melosCatalog.attributes||[]).map(x=>[x.label,x.value])
 ].filter(x=>x[1]):[];
 const melosEvidence=melosCatalog?'<div class="notice metadata-suggestion"><b>Ficha de producto · Ediciones Melos</b>'+melosRows.map(([k,v])=>'<small><b>'+esc(k)+':</b> '+esc(v)+'</small>').join('')+(melosCatalog.price?'<small>Precio de catálogo: '+esc(melosCatalog.price)+'</small>':'')+(melosCatalog.stock?'<small>Disponibilidad: '+esc(melosCatalog.stock)+'</small>':'')+(melosCatalog.url?'<small><a href="'+esc(melosCatalog.url)+'" target="_blank" rel="noopener noreferrer">Abrir ficha oficial ↗</a></small>':'')+'</div>':'';
 const lookupEvidence=evidence.catalogLookup||null,selectedLookup=lookupEvidence?.selected||null,lookupIds=(selectedLookup?.recoveredIdentifiers||[]).map(x=>metadataIdentifierLabel(x.type)+': '+x.value).join(' · ');
 const lookupAttempts=(lookupEvidence?.attempts||[]).map(x=>esc(x.source)+': '+(x.error?'error · '+esc(x.error):esc(x.note||String(x.results)+' resultado(s)'))+(x.url?' · <a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">Abrir búsqueda ↗</a>':'')).join(' · ');
 const detectedIdentifiers=evidence.identifiers||d.bibliographicIdentifiers||[];
  const worldcatLinks=detectedIdentifiers.filter(x=>['isbn','publisher_number','oclc'].includes(x.type)).map(identifier=>{
   const value=String(identifier.value||'').trim();
   const query=identifier.type==='publisher_number'?'mn='+value.replace(/[^0-9A-Z]/gi,'').toLowerCase():value;
   return'<small><a href="https://search.worldcat.org/search?q='+encodeURIComponent(query)+'" target="_blank" rel="noopener noreferrer">Buscar '+esc(metadataIdentifierLabel(identifier.type))+': '+esc(value)+' en WorldCat ↗</a></small>';
  }).join('');
  const lookupLine=lookupEvidence?'<small>Consultas externas: '+(lookupAttempts||'Sin consultas registradas')+'</small>'+(selectedLookup?'<small>Coincidencia: '+esc(selectedLookup.source||'Catálogo')+(lookupIds?' · Identificadores recuperados: '+esc(lookupIds):'')+(selectedLookup.sourceUrl?' · <a href="'+esc(selectedLookup.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Abrir registro ↗</a>':'')+'</small>':'<small>No se encontró una coincidencia exacta en las fuentes automáticas consultadas.</small>')+worldcatLinks:'';  
  const evidenceBox=(detectedIds.length||repeatedSummary||evidence.sampledPages?.length||lookupEvidence)?'<div class="notice metadata-suggestion"><b>Evidencia extraída del PDF y catálogos</b><small>Páginas examinadas: '+esc((evidence.sampledPages||candidate?.evidence?.sampledPages||[]).join(', ')||'No disponible')+' · '+esc(evidence.pageCount||'')+' páginas totales</small>'+(detectedIds.length?'<small>Identificadores detectados en el PDF: '+esc(detectedIds.join(' · '))+'</small>':'')+(repeatedSummary?'<small>Texto repetido: '+esc(repeatedSummary)+'</small>':'')+lookupLine+'</div>':'';
 const box=candidate?'<div class="notice metadata-suggestion"><b>Sugerencia de '+esc(candidate.source||'catálogo')+' · '+esc(candidate.score||0)+'/100</b><p>'+esc(candidate.title||'Sin título')+' · '+esc((candidate.authors||[]).join(', ')||'Autor no identificado')+' · '+esc(candidate.year||'Año sin indicar')+'</p><small>'+esc(candidateIdText)+' · Editorial: '+esc(candidate.publisher||'No informada')+'</small>'+(detectedIds.length?'<small>Detectado en el PDF: '+esc(detectedIds.join(' · '))+'</small>':'')+(repeatedSummary?'<small>Texto repetido: '+esc(repeatedSummary)+'</small>':'')+(candidate.sourceUrl?'<small><a href="'+esc(candidate.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Abrir ficha del producto ↗</a></small>':'')+'<button type="button" class="secondary" id="use-catalog-candidate">Usar esta sugerencia en el formulario</button></div>':'';
 m.innerHTML='<section class="modal metadata-modal"><header><b>Ficha bibliográfica</b><button id="close" type="button">Cerrar ×</button></header>'+box+evidenceBox+melosEvidence+'<form id="metadata-form"><label>Título<input name="title" maxlength="300" required value="'+esc(d.title)+'"></label><label>Autor/es<input name="authors" maxlength="1000" value="'+esc(d.authors.join(', '))+'" placeholder="Separar varios autores con coma"></label><div class="upload-grid"><label>Tipo de documento<select name="documentKind">'+[['unknown','Sin clasificar'],['book','Libro'],['academic','Tesis / trabajo académico'],['article','Artículo'],['music_score','Partitura / cancionero'],['periodical','Revista / publicación periódica'],['manual','Manual / guía'],['reference','Obra de referencia'],['other','Otro documento']].map(([v,t])=>'<option value="'+v+'" '+((d.documentKind||'unknown')===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Categoría<input name="category" maxlength="100" value="'+esc(d.category)+'" required></label><label>Año de publicación<input name="publicationYear" type="number" min="1000" max="2100" value="'+esc(d.year)+'" placeholder="Opcional"></label><label>Colección<select name="collectionId"><option value="">Sin colección</option>'+collections.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===d.collectionId?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label><label>Cantidad de páginas<input name="pageCount" type="number" min="1" max="100000" value="'+esc(d.pageCount||'')+'" placeholder="Opcional"></label><label>ISBN principal<input name="isbn" maxlength="32" value="'+esc(d.isbn||'')+'"></label><div class="isbn-lookup-panel"><label>ISBN para buscar (puede ser alternativo)<input id="manual-isbn-value" type="text" inputmode="numeric" maxlength="24" placeholder="978… o ISBN-10" value="'+esc(metadataValidIsbn(d.isbn)||'')+'"></label><button class="secondary" id="manual-isbn-search" type="button">Buscar ISBN en catálogos</button><small>La búsqueda consulta ISBNLab, Open Library, Google Search e ISBN Argentina. Si ya hay otro ISBN principal, el consultado se conserva como identificador alternativo.</small><div id="manual-isbn-status" role="status" aria-live="polite"></div><div id="manual-isbn-results"></div></div><label>Editorial<input name="publisher" maxlength="200" value="'+esc(d.publisher||'')+'"></label></div><label>Otros identificadores bibliográficos<textarea name="bibliographicIdentifiers" rows="4" maxlength="2000" placeholder="ISSN: 1234-567X&#10;DOI: 10.xxxx/xxxxx&#10;ISMN: 9790...&#10;Número editorial: BA 11111 o MEL9152">'+esc(metadataFormatIdentifiers(d.bibliographicIdentifiers||[]))+'</textarea><small>Un identificador por línea. Se admiten ISBN, ISSN, DOI, ISMN, ISWC, OCLC y números editoriales o de plancha, incluidos BA y MEL de Ediciones Melos.</small></label><label>Temas / etiquetas<input name="tags" maxlength="1000" value="'+esc((d.tags||[]).join(', '))+'" placeholder="guitarra, armonía, piano…"></label><label>Descripción<textarea name="description" rows="4" maxlength="3000">'+esc(d.description)+'</textarea></label><p class="muted">Origen: '+esc(metadataSourceLabel(d.metadataSource||'filename'))+' · Coincidencia: '+esc(metadataMatchLabel(d.metadataMatchStatus,d.metadataConfidence))+' · Tipo probable: '+esc(metadataKindLabel(d.documentKind))+'</p><div class="metadata-actions"><button class="secondary" id="save-private" type="button">'+(published?'Guardar cambios':'Guardar sin publicar')+'</button><button class="primary" id="publish-toggle" type="button">'+(published?'Guardar y retirar del catálogo':'Guardar y publicar')+'</button></div></form></section>';
 document.body.append(m);m.querySelector('#close').onclick=()=>m.remove();m.onclick=e=>{if(e.target===m)m.remove()};
 const use=m.querySelector('#use-catalog-candidate');if(use)use.onclick=()=>{
  const form=m.querySelector('#metadata-form'),set=(n,v)=>{const field=form.elements.namedItem(n);if(field&&v!==undefined&&v!==null&&v!=='')field.value=v};
  set('title',candidate.title);set('authors',(candidate.authors||[]).join(', '));set('publicationYear',candidate.year);set('isbn',(candidate.isbns||[]).find(x=>metadataValidIsbn(x))||'');set('publisher',candidate.publisher);set('description',candidate.description);set('tags',(candidate.tags||[]).join(', '));set('pageCount',candidate.pageCount);
  const kind=candidate.documentKind||(candidate.printType==='BOOK'?'book':'unknown');
  set('documentKind',kind);set('category',metadataCategoryFromTags(candidate.tags||[],kind));
  if(candidate.identifiers?.length)set('bibliographicIdentifiers',metadataFormatIdentifiers(metadataUniqueIdentifiers([...(d.bibliographicIdentifiers||[]),...candidate.identifiers])));
  toast('Sugerencia cargada. Revisá título, autor e identificadores antes de guardar.');
 };

 let manualIsbnCandidates=[];
 const manualIsbnButton=m.querySelector('#manual-isbn-search');
 const manualIsbnInput=m.querySelector('#manual-isbn-value');
 const manualIsbnStatus=m.querySelector('#manual-isbn-status');
 const manualIsbnResults=m.querySelector('#manual-isbn-results');
 const applyManualIsbnCandidate=(item)=>{
  const form=m.querySelector('#metadata-form'),queryIsbn=item.queryIsbn,candidate=item.candidate;
  const set=(name,value)=>{
   const field=form.elements.namedItem(name);
   if(field&&value!==undefined&&value!==null&&value!=='')field.value=value;
  };
  set('title',candidate.title);
  set('authors',(candidate.authors||[]).join(', '));
  set('publicationYear',candidate.year);
  set('publisher',candidate.publisher);
  set('description',candidate.description);
  set('tags',(candidate.tags||[]).join(', '));
  set('pageCount',candidate.pageCount);
  const kind=candidate.documentKind||(candidate.printType==='BOOK'?'book':'unknown');
  set('documentKind',kind);
  set('category',metadataCategoryFromTags(candidate.tags||[],kind));
  const currentIsbn=String(form.elements.namedItem('isbn')?.value||'').trim();
  if(!metadataValidIsbn(currentIsbn))set('isbn',queryIsbn);
  const typedIdentifiers=metadataParseIdentifierInput(String(form.elements.namedItem('bibliographicIdentifiers')?.value||''));
  const queryIdentifier={type:'isbn',value:queryIsbn,normalized:queryIsbn,source:'manual_lookup',pages:[],occurrences:0,confidence:100};
  const allIdentifiers=metadataUniqueIdentifiers([
   ...(d.bibliographicIdentifiers||[]),
   ...typedIdentifiers,
   queryIdentifier,
   ...(candidate.identifiers||metadataCandidateIdentifiers(candidate))
  ]);
  set('bibliographicIdentifiers',metadataFormatIdentifiers(allIdentifiers));
  manualIsbnStatus.textContent='Ficha cargada en el formulario. El ISBN consultado quedó conservado entre los identificadores; revisá los datos antes de guardar.';
  toast('Ficha encontrada por ISBN cargada. Revisá los datos antes de guardar.');
 };

 if(manualIsbnButton)manualIsbnButton.onclick=async()=>{
  const queryIsbn=metadataValidIsbn(manualIsbnInput?.value||'');
  if(!queryIsbn){
   manualIsbnStatus.textContent='El número ingresado no supera la validación ISBN-10/ISBN-13.';
   manualIsbnResults.innerHTML='';
   return toast('Ingresá un ISBN-10 o ISBN-13 válido.');
  }
  manualIsbnInput.value=queryIsbn;
  manualIsbnButton.disabled=true;
  const googleSearchUrl='https://www.google.com/search?hl=es&tbo=p&tbm=bks&q=isbn:'+encodeURIComponent(queryIsbn);
  manualIsbnResults.innerHTML='';
  manualIsbnStatus.textContent='Consultando ISBNLab, Open Library, Google Search e ISBN Argentina…';
  try{
   const form=m.querySelector('#metadata-form'),formData=new FormData(form);
   const enteredAuthors=String(formData.get('authors')||'').split(',').map(x=>x.trim()).filter(Boolean);
   const priorIds=d.bibliographicIdentifiers||[];
   const queryIdentifier={type:'isbn',value:queryIsbn,normalized:queryIsbn,source:'manual_lookup',pages:[],occurrences:0,confidence:100};
   const context={
    title:String(formData.get('title')||'').trim(),
    authors:enteredAuthors,
    isbn:queryIsbn,
    publisher:String(formData.get('publisher')||'').trim(),
    year:Number(formData.get('publicationYear'))||null,
    identifiers:[...priorIds,queryIdentifier]
   };
   const sources=[
    {name:'ISBNLab',run:()=>isbnLabSearch(queryIsbn)},
    {name:'Open Library',run:()=>openLibrarySearch({isbn:queryIsbn})},
    {name:'Google Search',run:()=>googleBooksSearch({isbn:queryIsbn})},
    {name:'ISBN Argentina',run:()=>isbnArgentinaSearch(queryIsbn)}
   ];
   const found=[],sourceStatus=[],unavailable=[];
   for(const source of sources){
    try{
     const items=(await source.run()||[]).filter(x=>metadataTitleUsable(x.title));
     sourceStatus.push(source.name+': '+items.length+' resultado(s)');
     for(const candidate of items)found.push({...candidate,lookupSource:candidate.source||source.name});
     if(items.length)break;
    }catch(error){
     const detail=String(error?.message||error||'error').slice(0,180);
     let displayDetail=source.name==='Google Search'?detail.replace(/^Google Search\s+/,''):detail;
     sourceStatus.push(source.name+': '+displayDetail);
     unavailable.push(source.name);
    }
   }
   const unique=new Map();
   for(const candidate of found){
    const key=metadataTextKey(candidate.title)+'|'+metadataTextKey((candidate.authors||[]).join(' '))+'|'+metadataTextKey(candidate.publisher||'');
    const previous=unique.get(key);
    if(!previous)unique.set(key,candidate);
    else{
     const sourcesFound=[...new Set([...(previous.lookupSources||[previous.lookupSource]),candidate.lookupSource])];
     if((candidate.isbns||[]).length>(previous.isbns||[]).length)unique.set(key,{...candidate,lookupSources:sourcesFound});
     else previous.lookupSources=sourcesFound;
    }
   }
   const ranked=[...unique.values()].map(candidate=>({
    candidate:metadataRankCandidate(candidate,context),
    queryIsbn,
    exactIsbn:(candidate.isbns||[]).some(value=>metadataValidIsbn(value)===queryIsbn),
   })).sort((a,b)=>b.candidate.score-a.candidate.score||b.candidate.titleSimilarity-a.candidate.titleSimilarity);
   manualIsbnCandidates=ranked;
   manualIsbnStatus.textContent=sourceStatus.join(' · ');
   if(!ranked.length){
    const agencyUrl='https://www.isbn.org.ar/web/busqueda-simple.html';
    const emptyMessage=unavailable.length
     ?'No se pudo confirmar si existe una ficha para este ISBN porque no respondieron correctamente estas fuentes: '+unavailable.join(', ')+'. Un error de conexión no significa que el ISBN no exista.'
     :'Ninguna fuente devolvió una ficha para este ISBN. El número es formalmente válido, pero no se encontró un registro bibliográfico.';
    manualIsbnResults.innerHTML='<div class="isbn-lookup-empty">'+esc(emptyMessage)+'</div>'+ '<small><a href="'+esc(agencyUrl)+'" target="_blank" rel="noopener noreferrer">Abrir la búsqueda oficial de ISBN Argentina ↗</a> · <a href="'+esc(googleSearchUrl)+'" target="_blank" rel="noopener noreferrer">Buscar este ISBN en Google ↗</a></small>';
   }else{
    const agencyUrl='https://www.isbn.org.ar/web/busqueda-simple.html';
    manualIsbnResults.innerHTML='<div class="isbn-lookup-result-count">'+ranked.length+' ficha(s) encontrada(s). Elegí una para cargarla en el formulario y revisarla.</div>'+ '<small><a href="'+esc(agencyUrl)+'" target="_blank" rel="noopener noreferrer">Ver también la búsqueda oficial de ISBN Argentina ↗</a> · <a href="'+esc(googleSearchUrl)+'" target="_blank" rel="noopener noreferrer">Buscar este ISBN en Google ↗</a></small>'+ranked.slice(0,8).map((item,index)=>{
     const candidate=item.candidate;
     const identifiers=(candidate.isbns||[]).slice(0,5).join(' · ');
     const link=candidate.sourceUrl&&/^https?:\/\//i.test(candidate.sourceUrl)?'<a href="'+esc(candidate.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Abrir registro ↗</a>':'';
     return '<article class="isbn-lookup-result"><div><b>'+esc(candidate.title||'Sin título')+'</b><small>'+esc((candidate.authors||[]).join(', ')||'Autor no informado')+' · '+esc(candidate.publisher||'Editorial no informada')+'</small><small>'+esc(candidate.source||'Catálogo')+' · '+esc(candidate.score)+'/100 · '+(item.exactIsbn?'ISBN consultado presente en la ficha':'resultado de búsqueda por ISBN')+'</small>'+(identifiers?'<small>ISBN de la ficha: '+esc(identifiers)+'</small>':'')+(link?'<small>'+link+'</small>':'')+'</div><button class="small-action" type="button" data-use-manual-isbn="'+index+'">Usar esta ficha</button></article>';
    }).join('');
    manualIsbnResults.querySelectorAll('[data-use-manual-isbn]').forEach(button=>{
     button.onclick=()=>{const item=manualIsbnCandidates[Number(button.dataset.useManualIsbn)];if(item)applyManualIsbnCandidate(item)};
    });
   }
  }catch(error){
   manualIsbnStatus.textContent='No se pudo completar la búsqueda: '+(error?.message||'error inesperado');
   manualIsbnResults.innerHTML='';
   console.warn('Manual ISBN lookup failed:',error);
  }finally{
  manualIsbnButton.disabled=false
 }
 };

 const save=async publish=>{
  const data=new FormData(m.querySelector('#metadata-form')),title=String(data.get('title')||'').trim(),year=String(data.get('publicationYear')||''),pages=String(data.get('pageCount')||''),kind=String(data.get('documentKind')||'unknown');
  const parsedIdentifiers=metadataParseIdentifierInput(String(data.get('bibliographicIdentifiers')||''));
  const previousIdentifiers=d.bibliographicIdentifiers||[];
  const identifierList=parsedIdentifiers.map(item=>{
   const prior=previousIdentifiers.find(old=>old.type===item.type&&metadataNormalizeIdentifier(old.type,old.value)===item.normalized);
   return prior?{...prior,value:item.value,normalized:item.normalized}:{...item,source:'manual'};
  });
  const isbnText=String(data.get('isbn')||'').trim(),validIsbn=isbnText?metadataValidIsbn(isbnText):null;
  if(isbnText&&!validIsbn)return toast('El ISBN ingresado no supera la validación de dígitos.');
  if(validIsbn)identifierList.push({type:'isbn',value:validIsbn,normalized:validIsbn,source:'manual',pages:[],occurrences:0,confidence:100});
  const identifiers=metadataUniqueIdentifiers(identifierList),savedIsbn=validIsbn||identifiers.find(x=>x.type==='isbn')?.value||null;
  const values={title,authors:String(data.get('authors')||'').split(',').map(x=>x.trim()).filter(Boolean),publication_year:year?Number(year):null,category:String(data.get('category')||'General').trim()||'General',description:String(data.get('description')||'').trim(),collection_id:String(data.get('collectionId')||'')||null,page_count:pages?Number(pages):null,isbn:savedIsbn,publisher:String(data.get('publisher')||'').trim()||null,tags:String(data.get('tags')||'').split(',').map(x=>x.trim()).filter(Boolean),bibliographic_identifiers:identifiers,document_kind:kind,metadata_source:'manual',metadata_reviewed:true,metadata_status:'complete',metadata_error:null,metadata_match_status:['other','periodical','article'].includes(kind)?'non_book':'matched',metadata_confidence:100,metadata_candidate:null,metadata_checked_at:new Date().toISOString(),is_published:publish};
  if(!title)return toast('El título es obligatorio.');
  if(values.publication_year!==null&&(!Number.isInteger(values.publication_year)||values.publication_year<1000||values.publication_year>2100))return toast('Revisá el año.');
  if(values.page_count!==null&&(!Number.isInteger(values.page_count)||values.page_count<1||values.page_count>100000))return toast('Revisá las páginas.');
  const{error}=await db.from('documents').update(values).eq('id',id);
  if(error)return toast('No se pudo guardar: '+error.message);
  m.remove();toast(publish?'Ficha publicada.':published?'Cambios guardados y retirado del catálogo.':'Ficha guardada como borrador.');await loadUser(me);
 };
 m.querySelector('#save-private').onclick=()=>save(published);m.querySelector('#publish-toggle').onclick=()=>save(!published);
}

function usersPage(){
 const statusLabel=status=>status==='active'?'Activo':status==='paused'?'Pausado':'Suspendido';
 return '<div class="heading"><div><h1>Usuarios</h1><p>Asigná uno o varios roles a cada cuenta; las capacidades se acumulan.</p></div><button class="primary" id="add">+ Crear usuario</button></div><div class="panel"><table class="user-table"><tr><th>Usuario</th><th>Correo</th><th>Roles</th><th>Estado</th><th>Acciones</th></tr>'+users.map(u=>'<tr><td><b>'+esc(u.name||'Sin nombre')+'</b><small>@'+esc(u.username||'sin username')+'</small></td><td>'+esc(u.email)+'</td><td>'+rolesLabel(u.roles||[u.role])+'</td><td>'+statusLabel(u.status)+(u.access_message?'<small>'+esc(u.access_message)+'</small>':'')+'</td><td><button class="small-action" data-edit-user="'+esc(u.id)+'">Editar</button>'+((u.roles||[u.role]).includes('teacher')&&u.status==='active'?'<button class="small-action" data-teacher-subjects="'+esc(u.id)+'">Asignar materias</button>':'')+(u.id!==me.id?'<button class="small-action danger" data-delete-user="'+esc(u.id)+'">Eliminar</button>':'<span class="muted">Tu cuenta</span>')+'</td></tr>').join('')+'</table></div>';
}

const BENEFIT_STATUS_LABELS={submitted:'Recibida',in_review:'En revisión',needs_info:'Falta información',approved:'Aprobada',delivered:'Entregada',closed:'Cerrada'};
const BENEFIT_PROGRAM_LABELS={instrument_teacher:'Profesorado de instrumento',music_teacher:'Profesorado de música',technician:'Tecnicatura',other:'Otro'};
const BENEFIT_NAMES={ableton_live_intro:'Ableton Live Intro',guitar_pro_8:'Guitar Pro 7 y 8',melodyne_5_essential:'Melodyne 5 Essential'};
async function refreshBenefitRequests(){
 const {data,error}=await db.from('benefit_requests').select('id,user_id,benefit_code,status,first_name,last_name,program,other_program,contact_email,hardware_code,private_activation_url,delivery_filename,delivery_size,delivery_content_type,created_at,updated_at').order('updated_at',{ascending:false});
 if(error)throw error;benefitRequests=data||[];return benefitRequests;
}
setInterval(()=>{if(document.visibilityState==='visible')void refreshNotifications()},45000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshNotifications()});
window.addEventListener('focus',()=>void refreshNotifications());
function benefitProgramLabel(request){return request.program==='other'?(request.other_program||'Otro'):BENEFIT_PROGRAM_LABELS[request.program]||'—'}
function abletonTutorialMarkup(){return "<details class=\"benefit-guide ableton-guide\"><summary>Cómo descargar, instalar y autorizar Live Intro</summary>\n<div class=\"ableton-guide-steps ableton-download-picker\">\n <section class=\"ableton-guide-step\">\n  <div class=\"ableton-guide-step-heading\"><span>1</span><div><b>Elegí la versión</b><p>Primero seleccioná qué versión de Live Intro vas a instalar.</p></div></div>\n  <div class=\"ableton-choice-row\" role=\"group\" aria-label=\"Versión de Ableton Live Intro\">\n   <button type=\"button\" class=\"ableton-choice\" data-ableton-version=\"12\" aria-pressed=\"false\">Live Intro 12.4.17</button>\n   <button type=\"button\" class=\"ableton-choice\" data-ableton-version=\"11\" aria-pressed=\"false\">Live Intro 11.3.43</button>\n  </div>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-platform-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>2</span><div><b>Elegí tu sistema operativo</b><p>Las opciones de descarga se ajustan a la versión que seleccionaste.</p></div></div>\n  <div class=\"ableton-choice-row\" role=\"group\" aria-label=\"Sistema operativo\">\n   <button type=\"button\" class=\"ableton-choice\" data-ableton-platform=\"windows\" aria-pressed=\"false\">Windows 64 bits</button>\n   <button type=\"button\" class=\"ableton-choice\" data-ableton-platform=\"mac\" aria-pressed=\"false\">macOS</button>\n  </div>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-download-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>↓</span><div><b>Descargá el instalador</b><p>Elegí el paquete correspondiente y guardalo en tu carpeta de descargas.</p></div></div>\n  <div class=\"ableton-download-list\">\n   <a class=\"ableton-download-button\" data-ableton-download=\"12-windows\" href=\"https://cdn-downloads.ableton.com/channels/12.4.17/ableton_live_intro_12.4.17_64.zip\" target=\"_blank\" rel=\"noopener noreferrer\" hidden>Descargar Live Intro 12 · Windows 64 bits <span>ZIP</span></a>\n   <a class=\"ableton-download-button\" data-ableton-download=\"12-mac\" href=\"https://cdn-downloads.ableton.com/channels/12.4.17/ableton_live_intro_12.4.17_universal.dmg\" target=\"_blank\" rel=\"noopener noreferrer\" hidden>Descargar Live Intro 12 · macOS Universal <span>DMG</span></a>\n   <a class=\"ableton-download-button\" data-ableton-download=\"11-windows\" href=\"https://cdn-downloads.ableton.com/channels/11.3.43/ableton_live_intro_11.3.43_64.zip\" target=\"_blank\" rel=\"noopener noreferrer\" hidden>Descargar Live Intro 11 · Windows 64 bits <span>ZIP</span></a>\n   <a class=\"ableton-download-button\" data-ableton-download=\"11-mac-universal\" href=\"https://cdn-downloads.ableton.com/channels/11.3.43/ableton_live_intro_11.3.43_universal.dmg\" target=\"_blank\" rel=\"noopener noreferrer\" hidden>Descargar Live Intro 11 · macOS Universal <span>DMG</span></a>\n   <a class=\"ableton-download-button\" data-ableton-download=\"11-mac-intel\" href=\"https://cdn-downloads.ableton.com/channels/11.3.43/ableton_live_intro_11.3.43_intel.dmg\" target=\"_blank\" rel=\"noopener noreferrer\" hidden>Descargar Live Intro 11 · macOS Intel <span>DMG</span></a>\n  </div>\n  <p class=\"ableton-download-hint\" data-ableton-mac-note hidden>En Live 11, usá <b>Universal</b> para Apple Silicon y Mac Intel con macOS 10.14 o posterior. La versión <b>Intel</b> es sólo para Mac Intel con macOS 10.13 High Sierra.</p>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-install-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>3</span><div><b>Instalá Live</b><p>El procedimiento depende del sistema operativo.</p></div></div>\n  <div data-ableton-install=\"windows\" hidden>\n   <ol><li>Cuando termine la descarga, hacé clic derecho sobre el archivo ZIP y elegí <b>Extraer todo</b> o <b>Extraer</b>.</li><li>Abrí la carpeta extraída y ejecutá el instalador de <b>Ableton Live Intro</b> (el archivo termina en <b>Installer.exe</b>).</li><li>Seguí los pasos del instalador. Se recomienda conservar la ubicación predeterminada.</li></ol>\n   <figure class=\"benefit-guide-image\"><img src=\"https://help.ableton.com/hc/article_attachments/15639803782556\" alt=\"Ventana de Windows para extraer el ZIP de Ableton Live Intro 11\" loading=\"lazy\"><figcaption>Ejemplo oficial de extracción del paquete ZIP de Live Intro en Windows.</figcaption></figure>\n  </div>\n  <div data-ableton-install=\"mac\" hidden>\n   <ol><li>Abrí el archivo <b>.dmg</b> descargado.</li><li>En la ventana que se abre, arrastrá el icono de Ableton Live a la carpeta <b>Aplicaciones</b>.</li><li>Cuando termine la copia, cerrá la ventana y expulsá el volumen del instalador desde Finder.</li></ol>\n   <p class=\"ableton-download-hint\">En Mac, el paquete Universal funciona tanto en equipos con Apple Silicon como en Mac Intel compatibles. No necesitás abrir Live mediante Rosetta salvo que algún complemento antiguo lo requiera.</p>\n  </div>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-auth-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>4</span><div><b>Obtené el Código de hardware</b><p>Este identificador se genera dentro de Live y es distinto del número de serie.</p></div></div>\n  <ol><li>Abrí Ableton Live. En el diálogo de autorización elegí <b>Sin Internet en este ordenador</b>.</li><li>Si no aparece el diálogo, entrá en Preferencias: <b>Licenses / Maintenance</b> en Live 11 o <b>Licenses &amp; Updates</b> en Live 12, y pulsá <b>Authorize Offline</b>.</li><li>Copiá el Código de hardware que muestra Live. También podés guardarlo como archivo de texto.</li></ol>\n  <figure class=\"benefit-guide-image\"><img src=\"https://help.ableton.com/hc/article_attachments/12929960135836\" alt=\"Preferencias de Ableton Live 12 con la opción Authorize offline y la ventana que muestra el Código de hardware\" loading=\"lazy\"><figcaption>Captura oficial de la sección de licencias de Live 12. En Live 11 el nombre de la pestaña es “Licenses / Maintenance”.</figcaption></figure>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-request-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>5</span><div><b>Solicitá la autorización</b><p>Volvé al botón de solicitud de esta ficha y completá el formulario con tu nombre, formación, correo y Código de hardware. Se preparará el archivo AUZ correspondiente.</p></div></div>\n </section>\n <section class=\"ableton-guide-step\" data-ableton-delivery-step hidden>\n  <div class=\"ableton-guide-step-heading\"><span>6</span><div><b>Activá Live con el archivo AUZ</b><p>Cuando recibas la respuesta, abrí tu solicitud en «Mis solicitudes» y descargá el archivo de autorización <b>.auz</b>. Después, hacé doble clic en ese archivo o arrastralo sobre la ventana de autorización de Live.</p></div></div>\n </section>\n <p class=\"ableton-guide-sources\">Documentación oficial: <a href=\"https://help.ableton.com/hc/es/articles/209773565-Instalar-Live\" target=\"_blank\" rel=\"noopener noreferrer\">Instalar Live</a> · <a href=\"https://help.ableton.com/hc/en-us/articles/360000694884-What-is-a-hardware-code\" target=\"_blank\" rel=\"noopener noreferrer\">Qué es el Código de hardware</a> · <a href=\"https://help.ableton.com/hc/es/articles/360000573444-Autorizar-Live-sin-conexi%C3%B3n\" target=\"_blank\" rel=\"noopener noreferrer\">Autorizar Live sin conexión</a>.</p>\n</div></details>";}
function melodyneTutorialMarkup(){return '<details class="benefit-guide software-guide"><summary>Cómo descargar, instalar y activar Melodyne 5 Essential</summary><div class="melodyne-tutorial-top">'+
'<section class="software-guide-step melodyne-installer-panel"><div class="software-guide-step-heading"><span>↓</span><div><b>Descargá el instalador</b><p>Elegí el setup correspondiente al sistema operativo del equipo.</p></div></div><div class="melodyne-installer-links"><a class="software-guide-button" href="https://s3.eu-west-1.amazonaws.com/assets.celemony.com/Demos/Melodyne.5.4.2.006-Demo.exe" target="_blank" rel="noopener noreferrer">Windows · Descargar .exe <span>↗</span></a><a class="software-guide-button" href="https://s3.eu-west-1.amazonaws.com/assets.celemony.com/Demos/Melodyne.5.4.2.006-Demo.dmg" target="_blank" rel="noopener noreferrer">macOS · Descargar .dmg <span>↗</span></a></div><p class="software-guide-hint">Son instaladores de demostración publicados por Celemony. La licencia educativa de Melodyne 5 Essential se solicita por separado mediante el botón de esta ficha.</p></section>'+
'<section class="software-guide-step"><div class="software-guide-step-heading"><span>1</span><div><b>Solicitá el acceso</b><p>La licencia y sus instrucciones se gestionan desde tu solicitud privada.</p></div></div><ol><li>Usá el botón <b>Solicitar acceso</b> de esta ficha.</li><li>Recibirás en «Mis solicitudes» un enlace o los datos individuales necesarios para registrar tu licencia.</li><li>Seguí las instrucciones de registro de Celemony. Si todavía no tenés una cuenta, podrás crearla al registrar el número de serie.</li></ol><a class="software-guide-button" href="https://www.celemony.com/login" target="_blank" rel="noopener noreferrer">Abrir cuenta de Celemony <span>↗</span></a></section>'+
'</div><div class="software-guide-grid">'+
'<section class="software-guide-step"><div class="software-guide-step-heading"><span>2</span><div><b>Instalá Melodyne</b><p>El asistente instala la aplicación y los complementos de audio.</p></div></div><div class="software-platform-grid"><div><b>Windows</b><ol><li>Ejecutá el instalador descargado.</li><li>Seguí las indicaciones y conservá los componentes que use tu estación de audio, por ejemplo VST3 o AAX.</li><li>Al terminar, Melodyne independiente queda disponible desde el menú Inicio.</li></ol></div><div><b>macOS</b><ol><li>Abrí el instalador descargado y seguí el asistente.</li><li>Permití la instalación de los componentes que use tu programa: AU, VST3 o AAX.</li><li>Al terminar, Melodyne estará disponible en Aplicaciones y como complemento compatible.</li></ol></div></div></section>'+
'<section class="software-guide-step"><div class="software-guide-step-heading"><span>3</span><div><b>Activá tu licencia</b><p>La primera activación se realiza desde la computadora donde vas a utilizar Melodyne.</p></div></div><ol><li>Asegurate de tener conexión a Internet y abrí Melodyne por primera vez, de manera independiente o desde tu estación de audio.</li><li>Cuando aparezca el aviso, pulsá <b>Activate</b> e ingresá el número de serie recibido en tu solicitud.</li><li>Completá la activación y reiniciá tu estación de audio si el complemento todavía no aparece.</li></ol><figure class="benefit-guide-image"><img src="https://kb.avid.com/pkb/servlet/rtaImage?eid=ka9VP00000Tqovf&amp;feoid=00N6e00000HSEt1&amp;refid=0EM6e000005rmah" alt="Ventana de activación de Melodyne 5 con el botón Activate" loading="lazy"><figcaption>Ejemplo de la ventana de activación de Melodyne 5. Si lo abrís como complemento, puede aparecer dentro de tu estación de audio.</figcaption></figure><p class="software-guide-hint">La licencia estándar de Melodyne Essential permite usarla en una estación de trabajo a la vez. Si vas a cambiar de computadora, consultá primero cómo liberar la activación anterior.</p></section>'+
'</div><p class="software-guide-sources">Documentación oficial: <a href="https://helpcenter.celemony.com/M5/doc/melodyneEssential5/es/M5tour_InstallationActivation?env=standAlone" target="_blank" rel="noopener noreferrer">Instalación y activación de Melodyne 5 Essential</a> · <a href="https://www.celemony.com/login" target="_blank" rel="noopener noreferrer">Cuenta de Celemony</a>.</p></details>'}
function guitarProTutorialMarkup(){return '<details class="benefit-guide software-guide"><summary>Cómo descargar, instalar y activar Guitar Pro 7 u 8</summary>'+
'<div class="ableton-guide-steps guitarpro-download-picker">'+
'<section class="ableton-guide-step"><div class="ableton-guide-step-heading"><span>1</span><div><b>Elegí la versión</b><p>Seleccioná la edición que vas a instalar.</p></div></div><div class="ableton-choice-row" role="group" aria-label="Versión de Guitar Pro">'+
'<button type="button" class="ableton-choice" data-guitarpro-version="8" aria-pressed="false">Guitar Pro 8</button>'+
'<button type="button" class="ableton-choice" data-guitarpro-version="7" aria-pressed="false">Guitar Pro 7</button>'+
'</div><p class="ableton-download-hint">Guitar Pro 8 es la opción para Windows actuales. Guitar Pro 7 se mantiene como alternativa para Windows 7 y equipos que necesiten la versión anterior. En macOS podés elegir cualquiera de las dos según tu compatibilidad.</p></section>'+
'<section class="ableton-guide-step" data-guitarpro-platform-step hidden><div class="ableton-guide-step-heading"><span>2</span><div><b>Elegí tu sistema operativo</b><p>La descarga se ajustará a la versión y al sistema que selecciones.</p></div></div><div class="ableton-choice-row" role="group" aria-label="Sistema operativo">'+
'<button type="button" class="ableton-choice" data-guitarpro-platform="windows" aria-pressed="false">Windows</button>'+
'<button type="button" class="ableton-choice" data-guitarpro-platform="macos" aria-pressed="false">macOS</button>'+
'</div></section>'+
'<section class="ableton-guide-step" data-guitarpro-download-step hidden><div class="ableton-guide-step-heading"><span>3</span><div><b>Descargá el instalador</b><p>Usá el botón correspondiente a la combinación elegida.</p></div></div><div class="ableton-download-list">'+
'<button type="button" class="ableton-download-button guitarpro-download-button" data-guitarpro-download="8-windows" hidden>Descargar Guitar Pro 8 · Windows <span>EXE</span></button>'+
'<button type="button" class="ableton-download-button guitarpro-download-button" data-guitarpro-download="8-macos" hidden>Descargar Guitar Pro 8 · macOS <span>PKG</span></button>'+
'<button type="button" class="ableton-download-button guitarpro-download-button" data-guitarpro-download="7-windows" hidden>Descargar Guitar Pro 7 · Windows <span>EXE</span></button>'+
'<button type="button" class="ableton-download-button guitarpro-download-button" data-guitarpro-download="7-macos" hidden>Descargar Guitar Pro 7 · macOS <span>PKG</span></button>'+
'</div><p class="ableton-download-hint">Los instaladores se descargan desde el almacenamiento privado de la biblioteca.</p></section>'+
'<section class="ableton-guide-step" data-guitarpro-install-step hidden><div class="ableton-guide-step-heading"><span>4</span><div><b>Instalá Guitar Pro</b><p>Cuando termine la descarga, seguí las indicaciones para tu sistema.</p></div></div>'+
'<div data-guitarpro-install="windows" hidden><ol><li>Abrí el archivo <b>.exe</b> descargado.</li><li>Seguí los pasos del asistente de instalación y aceptá los cambios solicitados.</li><li>Al finalizar, iniciá Guitar Pro desde el menú Inicio o el acceso directo.</li></ol></div>'+
'<div data-guitarpro-install="macos" hidden><ol><li>Abrí el paquete <b>.pkg</b> descargado.</li><li>Seguí las instrucciones del instalador y autorizá los cambios que solicite macOS.</li><li>Al finalizar, iniciá Guitar Pro desde la carpeta Aplicaciones.</li></ol></div>'+
'<a class="software-guide-button" href="https://www.guitar-pro.com/es/docs/gp8/basics/installation/install" target="_blank" rel="noopener noreferrer">Ver guía de instalación <span>↗</span></a></section>'+
'<section class="ableton-guide-step" data-guitarpro-request-step hidden><div class="ableton-guide-step-heading"><span>5</span><div><b>Solicitá el serial de acceso</b><p>La autorización institucional se gestiona mediante una consulta privada.</p></div></div><ol><li>Usá el botón <b>Solicitar serial</b> de esta ficha.</li><li>En la consulta, indicá si instalaste <b>Guitar Pro 7</b> o <b>Guitar Pro 8</b>.</li><li>Recibirás el serial por el mismo historial privado de la solicitud.</li></ol></section>'+
'<section class="ableton-guide-step" data-guitarpro-activation-step hidden><div class="ableton-guide-step-heading"><span>6</span><div><b>Activá el programa con el serial recibido</b><p>La activación se completa dentro de Guitar Pro.</p></div></div><ol><li>Abrí Guitar Pro y entrá en la ventana de activación cuando el programa la muestre.</li><li>Escribí o pegá el serial que te facilitaron en la casilla correspondiente al <b>número de serie</b>.</li><li>Confirmá la activación y esperá el mensaje de validación del programa.</li></ol></section>'+
'<p class="ableton-guide-sources">Ayuda: <a href="https://www.guitar-pro.com/es/docs/gp8/basics/installation/install" target="_blank" rel="noopener noreferrer">Instalación de Guitar Pro</a>.</p>'+
'</div></details>'}
function benefitTutorialControl(markup,key){
 const match=markup.match(/^<details\b[^>]*><summary>([\s\S]*?)<\/summary>([\s\S]*)<\/details>$/);
 if(!match)return markup;
 return '<div class="benefit-card-tutorial"><button type="button" class="benefit-guide-toggle" data-benefit-guide-toggle="'+key+'" aria-expanded="false" aria-controls="benefit-guide-'+key+'">'+match[1]+'<span class="benefit-guide-chevron" aria-hidden="true">⌄</span></button><div class="benefit-guide-content" id="benefit-guide-'+key+'" hidden>'+match[2]+'</div></div>';
}
function benefitsPage(){
 const own=benefitRequests.filter(request=>request.user_id===me.id);
 const active=code=>own.find(request=>request.benefit_code===code&&request.status!=='closed');
 const action=(code,label)=>{const existing=active(code);return existing?'<button class="secondary" type="button" data-benefit-open="'+esc(existing.id)+'">Ver mi solicitud · '+esc(BENEFIT_STATUS_LABELS[existing.status]||existing.status)+'</button>':'<button class="primary" type="button" data-benefit-apply="'+code+'">'+label+'</button>'};
 const history=own.length?'<section class="benefit-history benefit-own-history"><div class="benefit-section-heading"><div><span class="eyebrow">SEGUIMIENTO</span><h2>Mis solicitudes</h2></div></div><div class="benefit-request-list">'+own.map(request=>'<article class="benefit-request-row"><div><b>'+esc(BENEFIT_NAMES[request.benefit_code]||request.benefit_code)+'</b><small>'+new Date(request.created_at).toLocaleDateString('es-AR')+' · '+esc(BENEFIT_STATUS_LABELS[request.status]||request.status)+'</small></div><button class="secondary" type="button" data-benefit-open="'+esc(request.id)+'">Abrir historial</button></article>').join('')+'</div></section>':'';
 const adminQueue=hasRole('admin')?'<section class="benefit-history benefit-admin-queue"><div class="benefit-section-heading"><div><span class="eyebrow">ADMINISTRACIÓN</span><h2>Solicitudes recibidas</h2></div><span class="benefit-count">'+benefitRequests.length+'</span></div>'+(benefitRequests.length?'<div class="benefit-request-list">'+benefitRequests.map(request=>{const owner=users.find(user=>user.id===request.user_id);return '<article class="benefit-request-row"><div><b>'+esc(BENEFIT_NAMES[request.benefit_code]||request.benefit_code)+'</b><small>'+esc(owner?.name||owner?.email||'Usuario')+' · '+new Date(request.created_at).toLocaleDateString('es-AR')+' · '+esc(BENEFIT_STATUS_LABELS[request.status]||request.status)+'</small></div><button class="secondary" type="button" data-benefit-open="'+esc(request.id)+'">Abrir solicitud</button></article>'}).join('')+'</div>':'<p class="muted">Todavía no hay solicitudes.</p>')+'</section>':'';
 const ableton='<article class="benefit-card benefit-card-row"><div class="benefit-card-main"><div class="benefit-product-heading"><span class="benefit-product-logo benefit-logo-ableton" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M6 8h5v32H6zM16 8h5v32h-5zM26 8h5v32h-5zM36 8h6v7h-6zM36 21h6v7h-6zM36 34h6v6h-6z"/></svg></span><div><span class="benefit-category">Producción musical</span><h2>Ableton Live Intro</h2></div></div></div>'+benefitTutorialControl(abletonTutorialMarkup(),'ableton')+'<div class="benefit-card-foot">'+action('ableton_live_intro','Solicitar beneficio')+'</div></article>';
 const guitar='<article class="benefit-card benefit-card-row"><div class="benefit-card-main"><div class="benefit-product-heading"><span class="benefit-product-logo benefit-logo-guitarpro" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M24 3.5C13.7 3.5 6 9.2 6 18.3c0 10.8 12.5 24 18 26.2 5.5-2.2 18-15.4 18-26.2C42 9.2 34.3 3.5 24 3.5Z" fill="currentColor"/><text x="24" y="23.5" text-anchor="middle" fill="var(--surface-alt)" font-family="Arial,sans-serif" font-size="13" font-weight="800">gp</text><text x="24" y="34" text-anchor="middle" fill="var(--surface-alt)" font-family="Arial,sans-serif" font-size="8" font-weight="700">7 / 8</text></svg></span><div><span class="benefit-category">Escritura musical</span><h2>Guitar Pro 7 y 8</h2></div></div></div>'+benefitTutorialControl(guitarProTutorialMarkup(),'guitarpro')+'<div class="benefit-card-foot">'+action('guitar_pro_8','Solicitar serial')+'</div></article>';
  const melodyne='<article class="benefit-card benefit-card-row"><div class="benefit-card-main"><div class="benefit-product-heading"><span class="benefit-product-logo benefit-logo-melodyne" aria-label="Logotipo Melodyne 5"><img src="https://upload.wikimedia.org/wikipedia/commons/0/00/Melodyne_logo.svg" alt="Melodyne" loading="lazy"><span class="benefit-logo-version">5</span></span><div><span class="benefit-category">Edición y afinación</span><h2>Melodyne 5 Essential</h2></div></div></div>'+benefitTutorialControl(melodyneTutorialMarkup(),'melodyne')+'<div class="benefit-card-foot">'+action('melodyne_5_essential','Solicitar acceso')+'</div></article>';
 return '<div class="heading benefits-heading"><div><span class="eyebrow">SOFTWARE Y RECURSOS</span><h1>Beneficios</h1><p>Licencias y recursos disponibles en esta sección. Cada opción tiene sus propios requisitos y un seguimiento privado.</p></div></div><section class="benefit-list" aria-label="Beneficios">'+ableton+guitar+melodyne+'</section>'+history+adminQueue+'<p class="benefits-note">Las solicitudes, respuestas y entregas sólo son visibles para quien las inició y el equipo de gestión.</p>';
}
function openBenefitApplication(code){
 if(code==='melodyne_5_essential')return createMelodyneRequest();
 if(code==='guitar_pro_8')return createGuitarProRequest();
 if(code!=='ableton_live_intro')return;
 const existing=benefitRequests.find(request=>request.user_id===me.id&&request.benefit_code===code&&request.status!=='closed');
 if(existing)return openBenefitRequest(existing.id);
 const modal=document.createElement('div');modal.className='modal-bg';
 modal.innerHTML='<section class="modal benefit-modal"><header><div><b>Solicitar Ableton Live Intro</b><small>Solicitud individual de autorización offline</small></div><button type="button" data-benefit-close>Cerrar</button></header><form id="benefit-ableton-form"><div class="benefit-form-grid"><label>Nombre<input name="firstName" maxlength="100" required autocomplete="given-name"></label><label>Apellido<input name="lastName" maxlength="100" required autocomplete="family-name"></label></div><label>¿Qué estás cursando?<select name="program" id="benefit-program" required><option value="">Seleccionar…</option><option value="instrument_teacher">Profesorado de instrumento</option><option value="music_teacher">Profesorado de música</option><option value="technician">Tecnicatura</option><option value="other">Otro</option></select></label><label id="benefit-other-wrap" hidden>Especificá qué estás cursando<input name="otherProgram" id="benefit-other-program" maxlength="160"></label><label>Correo electrónico de tu cuenta<input name="contactEmail" type="email" value="'+esc(me.email)+'" readonly required></label><label>Código de hardware (ID del sistema)<input name="hardwareCode" maxlength="200" required placeholder="Pegá aquí el código que muestra Ableton Live"></label><p class="muted">El Código de hardware se genera en Ableton Live después de instalarlo y abrir la opción de autorización sin conexión. Consultá la guía disponible en esta página antes de enviar el formulario.</p><div class="benefit-modal-actions"><button type="button" class="secondary" data-benefit-close>Cancelar</button><button type="submit" class="primary">Enviar solicitud</button></div></form></section>';
 document.body.append(modal);const close=()=>modal.remove();modal.querySelectorAll('[data-benefit-close]').forEach(button=>button.onclick=close);
 const program=modal.querySelector('#benefit-program'),otherWrap=modal.querySelector('#benefit-other-wrap'),otherInput=modal.querySelector('#benefit-other-program');
 program.onchange=()=>{otherWrap.hidden=program.value!=='other';otherInput.required=program.value==='other';if(program.value!=='other')otherInput.value=''};
 modal.querySelector('#benefit-ableton-form').onsubmit=async event=>{
  event.preventDefault();const fd=new FormData(event.currentTarget),payload={user_id:me.id,benefit_code:code,status:'submitted',first_name:String(fd.get('firstName')||'').trim(),last_name:String(fd.get('lastName')||'').trim(),program:String(fd.get('program')||''),other_program:fd.get('program')==='other'?String(fd.get('otherProgram')||'').trim():null,contact_email:me.email,hardware_code:String(fd.get('hardwareCode')||'').trim()};
  const submit=event.currentTarget.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='Enviando…';
  try{
   const {data,error}=await db.from('benefit_requests').insert(payload).select('id').single();if(error)throw error;
   await db.from('benefit_request_messages').insert({request_id:data.id,sender_id:me.id,message:'Envié mi solicitud de Ableton Live Intro. Quedo a disposición para cualquier aclaración.'});
   close();await refreshBenefitRequests();render();toast('Solicitud de Ableton recibida.');openBenefitRequest(data.id);
  }catch(error){submit.disabled=false;submit.textContent='Enviar solicitud';toast('No se pudo enviar la solicitud: '+(error.message||'Error inesperado'))}
 };
}
async function createGuitarProRequest(){
 const existing=benefitRequests.find(request=>request.user_id===me.id&&request.benefit_code==='guitar_pro_8'&&request.status!=='closed');
 if(existing)return openBenefitRequest(existing.id);
 try{
  const {data,error}=await db.from('benefit_requests').insert({user_id:me.id,benefit_code:'guitar_pro_8',status:'submitted'}).select('id').single();if(error)throw error;
  await db.from('benefit_request_messages').insert({request_id:data.id,sender_id:me.id,message:'Solicito el serial de acceso institucional para Guitar Pro 7 u 8. Indicaré por este medio cuál de las dos versiones voy a utilizar.'});
  await refreshBenefitRequests();render();toast('Consulta de serial para Guitar Pro recibida.');openBenefitRequest(data.id);
 }catch(error){toast('No se pudo registrar la consulta: '+(error.message||'Error inesperado'))}
}
async function createMelodyneRequest(){
 const existing=benefitRequests.find(request=>request.user_id===me.id&&request.benefit_code==='melodyne_5_essential'&&request.status!=='closed');
 if(existing)return openBenefitRequest(existing.id);
 try{
  const {data,error}=await db.from('benefit_requests').insert({user_id:me.id,benefit_code:'melodyne_5_essential',status:'submitted'}).select('id').single();if(error)throw error;
  await db.from('benefit_request_messages').insert({request_id:data.id,sender_id:me.id,message:'Solicito el enlace privado para acceder a Melodyne 5 Essential.'});
  await refreshBenefitRequests();render();toast('Solicitud de Melodyne recibida.');openBenefitRequest(data.id);
 }catch(error){toast('No se pudo crear la solicitud: '+(error.message||'Error inesperado'))}
}
async function openBenefitRequest(requestId){
 let request=benefitRequests.find(item=>item.id===requestId);
 if(!request){try{await refreshBenefitRequests();request=benefitRequests.find(item=>item.id===requestId)}catch(error){return toast('No se pudo abrir la solicitud: '+error.message)}}
 if(!request)return toast('La solicitud no está disponible para esta cuenta.');
 const {data:messages,error}=await db.from('benefit_request_messages').select('id,request_id,sender_id,message,created_at').eq('request_id',requestId).order('created_at',{ascending:true});
 if(error)return toast('No se pudo cargar el historial: '+error.message);
 const admin=hasRole('admin'),owner=users.find(user=>user.id===request.user_id),ownerName=owner?.name||owner?.email||'Usuario';
 const messageMarkup=(messages||[]).map(message=>{const mine=message.sender_id===me.id,author=mine?'Vos':admin?ownerName:'Administración';return '<article class="benefit-message '+(mine?'is-mine':'')+'"><div><b>'+esc(author)+'</b><time>'+esc(new Date(message.created_at).toLocaleString('es-AR'))+'</time></div><p>'+esc(message.message)+'</p></article>'}).join('')||'<p class="muted">Todavía no hay mensajes en esta solicitud.</p>';
 const details=request.benefit_code==='ableton_live_intro'?'<dl class="benefit-request-details"><div><dt>Nombre</dt><dd>'+esc(request.first_name)+' '+esc(request.last_name)+'</dd></div><div><dt>Formación</dt><dd>'+esc(benefitProgramLabel(request))+'</dd></div><div><dt>Correo</dt><dd>'+esc(request.contact_email)+'</dd></div><div><dt>Código de hardware</dt><dd>'+esc(request.hardware_code)+'</dd></div></dl>':request.benefit_code==='guitar_pro_8'?'<p class="muted">Consulta de acceso a Guitar Pro 8 mediante la licencia educativa multiordenador. Recibirás las indicaciones por este mismo historial.</p>':'<p class="muted">Solicitud de acceso a Melodyne 5 Essential. No requiere información adicional del usuario.</p>';
 const statusOptions=['submitted','in_review','needs_info','approved','delivered','closed'].map(value=>'<option value="'+value+'" '+(request.status===value?'selected':'')+'>'+BENEFIT_STATUS_LABELS[value]+'</option>').join('');
 const privateLink=request.private_activation_url&&/^https:\/\//i.test(request.private_activation_url)?'<div class="benefit-private-delivery"><b>Enlace privado de activación</b><a href="'+esc(request.private_activation_url)+'" target="_blank" rel="noopener noreferrer">Abrir enlace de registro / activación</a></div>':'';
 const download=request.benefit_code==='ableton_live_intro'&&request.delivery_filename&&!admin?'<div class="benefit-private-delivery"><b>Archivo de autorización listo</b><button type="button" class="primary" data-benefit-download="'+esc(request.id)+'">Descargar '+esc(request.delivery_filename)+'</button></div>':'';
 const adminFields=admin?'<form id="benefit-admin-update" class="benefit-admin-controls"><label>Estado de la solicitud<select name="status">'+statusOptions+'</select></label>'+(request.benefit_code==='melodyne_5_essential'?'<label>Enlace privado para este usuario<input type="url" name="privateUrl" placeholder="https://…" value="'+esc(request.private_activation_url||'')+'"></label><small>El enlace queda guardado en la solicitud y sólo lo puede abrir su titular y la administración.</small>':'')+'<button type="submit" class="secondary">Guardar estado y entrega</button></form>'+(request.benefit_code==='ableton_live_intro'?'<div class="benefit-admin-upload"><b>Entregar archivo .auz</b><input type="file" id="benefit-auz-file" accept=".auz,application/octet-stream"><button type="button" class="primary" id="benefit-upload-auz">Guardar y entregar archivo</button><small>El archivo se almacena en R2 privado. La descarga se habilita sólo para la cuenta solicitante.</small></div>':''):'';
 const modal=document.createElement('div');modal.className='modal-bg';
 modal.innerHTML='<section class="modal benefit-thread-modal"><header><div><b>'+esc(BENEFIT_NAMES[request.benefit_code]||request.benefit_code)+'</b><small>'+(admin?esc(ownerName)+' · ':'')+esc(BENEFIT_STATUS_LABELS[request.status]||request.status)+'</small></div><button type="button" data-benefit-close>Cerrar</button></header>'+details+privateLink+download+adminFields+'<section class="benefit-conversation"><div class="benefit-section-heading"><h3>Historial de la solicitud</h3></div><div class="benefit-message-list">'+messageMarkup+'</div><form id="benefit-message-form"><label>Mensaje<textarea name="message" rows="3" maxlength="5000" required placeholder="Escribí una respuesta o consulta…"></textarea></label><button type="submit" class="primary">Enviar mensaje</button></form></section></section>';
 document.body.append(modal);const close=()=>modal.remove();modal.querySelectorAll('[data-benefit-close]').forEach(button=>button.onclick=close);
 modal.querySelector('#benefit-message-form').onsubmit=async event=>{
  event.preventDefault();const form=event.currentTarget,message=form.elements.message.value.trim();if(!message)return;
  const button=form.querySelector('button');button.disabled=true;
  try{const result=await db.from('benefit_request_messages').insert({request_id:requestId,sender_id:me.id,message});if(result.error)throw result.error;await refreshBenefitRequests();modal.remove();await openBenefitRequest(requestId)}
  catch(error){button.disabled=false;toast('No se pudo enviar el mensaje: '+error.message)}
 };
 modal.querySelector('#benefit-admin-update')?.addEventListener('submit',async event=>{
  event.preventDefault();const fd=new FormData(event.currentTarget),status=String(fd.get('status')||'submitted'),updates={status};
  if(request.benefit_code==='melodyne_5_essential'){const url=String(fd.get('privateUrl')||'').trim();if(url&&!/^https:\/\//i.test(url))return toast('El enlace privado debe comenzar con https://');updates.private_activation_url=url||null;if(url&&status==='submitted')updates.status='delivered'}
  const button=event.currentTarget.querySelector('button');button.disabled=true;
  try{const result=await db.from('benefit_requests').update(updates).eq('id',requestId);if(result.error)throw result.error;await refreshBenefitRequests();modal.remove();toast('Solicitud actualizada.');await openBenefitRequest(requestId)}
  catch(error){button.disabled=false;toast('No se pudo actualizar: '+error.message)}
 });
 modal.querySelector('#benefit-upload-auz')?.addEventListener('click',async event=>{
  const file=modal.querySelector('#benefit-auz-file')?.files?.[0];if(!file)return toast('Seleccioná el archivo .auz.');
  if(!/\.auz$/i.test(file.name))return toast('El archivo debe tener extensión .auz.');
  if(!c.pdfGatewayUrl)return toast('No está configurado el gateway privado de archivos.');
  const button=event.currentTarget;button.disabled=true;button.textContent='Subiendo…';
  try{
   const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('La sesión expiró.');
   const endpoint=c.pdfGatewayUrl.replace(/\/+$/,'')+'/benefit-delivery/'+encodeURIComponent(requestId)+'?filename='+encodeURIComponent(file.name);
   const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/octet-stream'},body:file});
   if(!response.ok)throw new Error((await response.text())||'No se pudo guardar el archivo.');
   await refreshBenefitRequests();modal.remove();toast('Archivo .auz entregado de forma privada.');await openBenefitRequest(requestId);
  }catch(error){button.disabled=false;button.textContent='Guardar y entregar archivo';toast('No se pudo entregar el archivo: '+error.message)}
 });
 modal.querySelector('[data-benefit-download]')?.addEventListener('click',async event=>{
  const button=event.currentTarget;button.disabled=true;button.textContent='Descargando…';
  try{
   if(!c.pdfGatewayUrl)throw new Error('No está configurado el gateway privado de archivos.');
   const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('La sesión expiró.');
   const response=await fetch(c.pdfGatewayUrl.replace(/\/+$/,'')+'/benefit-delivery/'+encodeURIComponent(requestId),{headers:{Authorization:'Bearer '+session.access_token}});
   if(!response.ok)throw new Error((await response.text())||'No se pudo descargar el archivo.');
   const blob=await response.blob(),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=request.delivery_filename||'Ableton-Live-authorization.auz';document.body.append(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
  }catch(error){toast('No se pudo descargar el archivo: '+error.message)}
  finally{button.disabled=false;button.textContent='Descargar '+request.delivery_filename}
 });
}
function bindAbletonDownloadSelector(){
 const picker=document.querySelector('.ableton-download-picker');
 if(!picker)return;
 const versionButtons=[...picker.querySelectorAll('[data-ableton-version]')];
 const platformButtons=[...picker.querySelectorAll('[data-ableton-platform]')];
 const platformStep=picker.querySelector('[data-ableton-platform-step]');
 const downloadStep=picker.querySelector('[data-ableton-download-step]');
 const installStep=picker.querySelector('[data-ableton-install-step]');
 const authStep=picker.querySelector('[data-ableton-auth-step]');
 const requestStep=picker.querySelector('[data-ableton-request-step]');
 const deliveryStep=picker.querySelector('[data-ableton-delivery-step]');
 const macNote=picker.querySelector('[data-ableton-mac-note]');
 let version='';
 const hideDownloads=()=>picker.querySelectorAll('[data-ableton-download]').forEach(link=>link.hidden=true);
 const clearDownstream=()=>{
  platformButtons.forEach(button=>button.setAttribute('aria-pressed','false'));
  downloadStep.hidden=true;installStep.hidden=true;authStep.hidden=true;requestStep.hidden=true;deliveryStep.hidden=true;macNote.hidden=true;hideDownloads();
  picker.querySelectorAll('[data-ableton-install]').forEach(node=>node.hidden=true);
 };
 versionButtons.forEach(button=>button.addEventListener('click',()=>{
  version=button.dataset.abletonVersion||'';
  versionButtons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  platformStep.hidden=!version;
  clearDownstream();
 }));
 platformButtons.forEach(button=>button.addEventListener('click',()=>{
  const platform=button.dataset.abletonPlatform||'';
  platformButtons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  hideDownloads();macNote.hidden=true;
  picker.querySelectorAll('[data-ableton-install]').forEach(node=>node.hidden=true);
  let keys=[];
  if(version==='12'&&platform==='windows')keys=['12-windows'];
  if(version==='12'&&platform==='mac')keys=['12-mac'];
  if(version==='11'&&platform==='windows')keys=['11-windows'];
  if(version==='11'&&platform==='mac')keys=['11-mac-universal','11-mac-intel'];
  keys.forEach(key=>{const link=picker.querySelector('[data-ableton-download="'+key+'"]');if(link)link.hidden=false});
  macNote.hidden=!(version==='11'&&platform==='mac');
  downloadStep.hidden=!keys.length;installStep.hidden=!keys.length;authStep.hidden=!keys.length;requestStep.hidden=!keys.length;deliveryStep.hidden=!keys.length;
  const install=picker.querySelector('[data-ableton-install="'+platform+'"]');if(install)install.hidden=false;
 }));
}
function bindGuitarProDownloadSelector(){
 const picker=document.querySelector('.guitarpro-download-picker');
 if(!picker)return;
 const versionButtons=[...picker.querySelectorAll('[data-guitarpro-version]')];
 const platformButtons=[...picker.querySelectorAll('[data-guitarpro-platform]')];
 const platformStep=picker.querySelector('[data-guitarpro-platform-step]');
 const downloadStep=picker.querySelector('[data-guitarpro-download-step]');
 const installStep=picker.querySelector('[data-guitarpro-install-step]');
 const requestStep=picker.querySelector('[data-guitarpro-request-step]');
 const activationStep=picker.querySelector('[data-guitarpro-activation-step]');
 let version='';
 const hideDownloads=()=>picker.querySelectorAll('[data-guitarpro-download]').forEach(button=>button.hidden=true);
 const clearDownstream=()=>{
  platformButtons.forEach(button=>button.setAttribute('aria-pressed','false'));
  downloadStep.hidden=true;installStep.hidden=true;requestStep.hidden=true;activationStep.hidden=true;
  hideDownloads();
  picker.querySelectorAll('[data-guitarpro-install]').forEach(node=>node.hidden=true);
 };
 versionButtons.forEach(button=>button.addEventListener('click',()=>{
  version=button.dataset.guitarproVersion||'';
  versionButtons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  platformStep.hidden=!version;
  clearDownstream();
 }));
 platformButtons.forEach(button=>button.addEventListener('click',()=>{
  const platform=button.dataset.guitarproPlatform||'';
  platformButtons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  hideDownloads();
  picker.querySelectorAll('[data-guitarpro-install]').forEach(node=>node.hidden=true);
  const key=version+'-'+platform;
  const download=picker.querySelector('[data-guitarpro-download="'+key+'"]');
  const install=picker.querySelector('[data-guitarpro-install="'+platform+'"]');
  if(download)download.hidden=false;
  if(install)install.hidden=false;
  const available=!!download&&!!install;
  downloadStep.hidden=!available;installStep.hidden=!available;
  requestStep.hidden=!available;activationStep.hidden=!available;
 }));
}
function bindBenefitActions(){
 document.querySelectorAll('[data-benefit-apply]').forEach(button=>button.onclick=()=>openBenefitApplication(button.dataset.benefitApply));
 document.querySelectorAll('[data-benefit-open]').forEach(button=>button.onclick=()=>openBenefitRequest(button.dataset.benefitOpen));
 document.querySelectorAll('[data-benefit-guide-toggle]').forEach(button=>button.onclick=()=>{
  const panel=document.getElementById(button.getAttribute('aria-controls')||'');
  if(!panel)return;
  const opening=panel.hidden;panel.hidden=!opening;
  button.setAttribute('aria-expanded',String(opening));button.classList.toggle('is-open',opening);
 });
 document.querySelectorAll('[data-guitarpro-download]').forEach(button=>button.onclick=async()=>{
  const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
  const [version,platform]=String(button.dataset.guitarproDownload||'').split('-');button.disabled=true;
  try{
   if(!['7','8'].includes(version)||!['windows','macos'].includes(platform))throw new Error('Selección de instalador no válida.');
   const {data:{session}}=await db.auth.getSession();if(!session?.access_token)throw new Error('Iniciá sesión nuevamente para descargar el instalador.');
   const result=await installerApi('/installers/benefit-download?version='+encodeURIComponent(version)+'&platform='+encodeURIComponent(platform),session.access_token);
   if(tab)tab.location.href=result.url;else window.location.href=result.url;
  }catch(error){if(tab)tab.close();toast('No se pudo preparar la descarga: '+(error?.message||'error'))}
  finally{button.disabled=false}
 });

 bindAbletonDownloadSelector();
 bindGuitarProDownloadSelector();
}
function accountPage(){return '<div class="heading"><div><h1>Mi cuenta</h1><p>Administrá tus datos y métodos de acceso.</p></div></div><div class="panel account-panel"><form id="account-form"><label>Nombre visible<input name="fullName" maxlength="120" value="'+esc(me.name)+'" required></label><label>Nombre de usuario<input name="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]{3,32}" value="'+esc(me.username||'')+'" placeholder="ej. usuario.biblioteca"><small>3–32 caracteres: letras, números, punto, guion o guion bajo.</small></label><label>Correo electrónico<input name="email" type="email" value="'+esc(me.email)+'" required></label><div class="account-divider"></div><h3>Cambiar contraseña</h3><p class="muted">Dejá estos campos vacíos si no querés modificarla.</p><label>Nueva contraseña<input name="password" type="password" minlength="8" autocomplete="new-password"></label><label>Repetir nueva contraseña<input name="password2" type="password" minlength="8" autocomplete="new-password"></label><button class="primary">Guardar cambios</button></form></div>'}
async function saveAccount(e){e.preventDefault();const f=new FormData(e.currentTarget),fullName=String(f.get('fullName')||'').trim(),username=String(f.get('username')||'').trim().toLowerCase(),email=String(f.get('email')||'').trim().toLowerCase(),password=String(f.get('password')||''),password2=String(f.get('password2')||''),emailChanged=email!==me.email;if(!fullName)return toast('Ingresá tu nombre.');if(username&&!/^[a-z0-9._-]{3,32}$/.test(username))return toast('El username debe tener 3–32 caracteres válidos.');if(password&&password.length<8)return toast('La contraseña debe tener al menos 8 caracteres.');if(password!==password2)return toast('Las contraseñas no coinciden.');const {error:profileError}=await db.from('profiles').update({full_name:fullName,username:username||null}).eq('id',me.id);if(profileError)return toast('No se pudo guardar el perfil: '+profileError.message);const authUpdates={data:{full_name:fullName}};if(emailChanged)authUpdates.email=email;if(password)authUpdates.password=password;const {data,error}=await db.auth.updateUser(authUpdates);if(error)return toast('El perfil se guardó, pero falló la actualización de credenciales: '+error.message);me.name=fullName;me.username=username;me.email=data.user?.email||me.email;toast(emailChanged?'Perfil actualizado. Revisá tu correo para confirmar la nueva dirección.':'Datos de cuenta actualizados.');await loadUser(data.user||me)}
function catalogControls(){
 const tags=[...new Set(books.flatMap(x=>x.tags||[]))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
 const categories=[...new Set(books.map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
 const areaOptions=collections.filter(x=>!x.parentId).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})).map(area=>{
  const children=collections.filter(x=>x.parentId===area.id).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
  return '<optgroup label="'+esc(area.name)+'"><option value="'+esc(area.id)+'" '+(filterCollection===area.id?'selected':'')+'>Toda el área · '+esc(area.name)+'</option>'+children.map(x=>'<option value="'+esc(x.id)+'" '+(filterCollection===x.id?'selected':'')+'>↳ '+esc(x.name)+'</option>').join('')+'</optgroup>';
 }).join('');
 return '<details class="catalog-advanced"><summary><strong>Orden, presentación y filtros</strong><span>Opciones para afinar el catálogo</span></summary><div class="catalog-advanced-body"><div class="catalog-controls"><label>Ordenar<select id="sort-by"><option value="title" '+(sortBy==='title'?'selected':'')+'>Título</option><option value="year" '+(sortBy==='year'?'selected':'')+'>Antigüedad · año</option><option value="pages" '+(sortBy==='pages'?'selected':'')+'>Extensión · páginas</option></select></label><button id="sort-dir" class="secondary">'+(sortDir==='asc'?'Ascendente ↑':'Descendente ↓')+'</button><label>Presentación<select id="view-mode"><option value="grid" '+(viewMode==='grid'?'selected':'')+'>Cuadrícula</option><option value="list" '+(viewMode==='list'?'selected':'')+'>Lista</option></select></label><label>Densidad<select id="density"><option value="2" '+(density===2?'selected':'')+'>Cómoda</option><option value="3" '+(density===3?'selected':'')+'>Normal</option><option value="4" '+(density===4?'selected':'')+'>Compacta</option><option value="5" '+(density===5?'selected':'')+'>Muy compacta</option></select></label><label>Área / colección<select id="filter-collection"><option value="">Todas</option>'+areaOptions+'</select></label><label>Categoría<select id="filter-category"><option value="">Todas</option>'+categories.map(x=>'<option value="'+esc(x)+'" '+(filterCategory===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label><div class="tag-filter-control"><span class="catalog-filter-label">Etiquetas</span><button type="button" class="tag-filter-trigger" data-tag-filter-toggle aria-expanded="false"><span id="tag-filter-count">'+(filterTags.size?filterTags.size+' seleccionadas':'Todas')+'</span><span aria-hidden="true">▾</span></button><div class="tag-filter-menu" hidden><div class="tag-filter-menu-head"><strong>Etiquetas</strong><button type="button" data-clear-tag-filters>Desmarcar todas</button></div><div class="tag-filter-options">'+(tags.length?tags.map(t=>'<label><input type="checkbox" data-tag-filter value="'+esc(t)+'" '+(filterTags.has(t)?'checked':'')+'><span>'+esc(t)+'</span></label>').join(''):'<small class="muted">Todavía no hay etiquetas disponibles.</small>')+'</div></div></div><button class="secondary clear-catalog-filters" data-clear-filters="1" type="button">Limpiar filtros</button></div></div></details>';
}
function catalogFilterSummary(count){
 const chips=[],selected=collections.find(c=>c.id===filterCollection);
 if(query.trim())chips.push('<button type="button" data-remove-filter="query">Búsqueda: '+esc(query.trim())+' <span aria-hidden="true">×</span></button>');
 if(selected)chips.push('<button type="button" data-remove-filter="collection">'+(selected.parentId?'Colección: ':'Área: ')+esc(selected.name)+' <span aria-hidden="true">×</span></button>');
 if(filterCategory)chips.push('<button type="button" data-remove-filter="category">Categoría: '+esc(filterCategory)+' <span aria-hidden="true">×</span></button>');
 for(const tag of filterTags)chips.push('<button type="button" data-remove-filter="tag" data-filter-value="'+esc(tag)+'">'+esc(tag)+' <span aria-hidden="true">×</span></button>');
 return '<div class="catalog-filter-summary"><span>'+count+' resultado(s)'+(chips.length?' · filtros activos':' · catálogo completo')+'</span>'+(chips.length?'<div class="catalog-filter-chips">'+chips.join('')+'</div><button type="button" class="catalog-clear-all" data-remove-filter="all">Quitar todos</button>':'')+'</div>';
}
function bindCatalogFilterActions(){
 document.querySelectorAll('[data-remove-filter]').forEach(button=>button.onclick=()=>{
  const kind=button.dataset.removeFilter;
  if(kind==='all'){query='';filterCollection='';filterCategory='';filterTags.clear();const input=document.querySelector('#search');if(input)input.value=''}
  if(kind==='query'){query='';const input=document.querySelector('#search');if(input)input.value=''}
  if(kind==='collection')filterCollection='';
  if(kind==='category')filterCategory='';
  if(kind==='tag')filterTags.delete(button.dataset.filterValue||'');
  render();
 });
}
function areaChildren(areaId){return collections.filter(c=>c.parentId===areaId)}
function areaStats(area){const children=areaChildren(area.id),ids=new Set(children.map(c=>c.id));return {children,count:books.filter(b=>ids.has(b.collectionId)).length}}
function areaGlyph(name){
 const n=String(name||'').toLocaleLowerCase('es');
 if(n.includes('guitarra'))return 'GC';
 if(n.includes('piano'))return 'PI';
 if(n.includes('canto')||n.includes('voz'))return 'VO';
 if(n.includes('vientos'))return 'VI';
 if(n.includes('cuerdas'))return 'CU';
 if(n.includes('percusión'))return 'PE';
 if(n.includes('tango'))return 'TA';
 if(n.includes('folklore'))return 'FO';
 if(n.includes('popular')||n.includes('jazz'))return 'MP';
 if(n.includes('clásica'))return 'CL';
 if(n.includes('cámara'))return 'CA';
 if(n.includes('teoría'))return 'TE';
 if(n.includes('educación'))return 'ED';
 if(n.includes('historia'))return 'HI';
 return n.split(/\s+/).filter(Boolean).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'MB';
}
function collectionAreas(limit=8){
 const areas=collections.filter(c=>!c.parentId).map(area=>({...area,...areaStats(area)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'es',{sensitivity:'base'})).slice(0,limit);
 if(!areas.length)return '<div class="empty-state">Todavía no hay áreas para explorar.</div>';
 return '<div class="area-grid">'+areas.map(area=>'<article class="area-card"><button type="button" data-collection="'+esc(area.id)+'"><span class="area-icon" aria-hidden="true">'+areaGlyph(area.name)+'</span><strong>'+esc(area.name)+'</strong><small>'+area.count+' documentos</small><span class="area-card-meta">'+area.children.length+' colecciones</span></button></article>').join('')+'</div>';
}
function shelf(title,sub,list,target,more){
 return '<section class="sh-section"><div class="sh-head"><div><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':'')+'</div>'+(target?'<button type="button" class="link-more" data-page="'+target+'">'+more+'</button>':'')+'</div><div class="sh-row">'+list.map(card).join('')+'</div></section>';
}
function homeAreaChips(limit){
 const areas=collections.filter(c=>!c.parentId).map(area=>({...area,...areaStats(area)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'es',{sensitivity:'base'})).slice(0,limit);
 if(!areas.length)return '';
 return '<div class="cat-row">'+areas.map(a=>'<button type="button" class="cat-chip" data-collection="'+esc(a.id)+'">'+esc(a.name)+'<small>'+a.count+'</small></button>').join('')+'</div>';
}
function homePage(){
 const shuffled=[...books];
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
 const sorted=[...books].sort((a,b)=>Date.parse(b.createdAt||'')-Date.parse(a.createdAt||'')),recent=sorted.slice(0,12),favBooks=books.filter(b=>favs.has(b.id)).slice(0,12),areaCount=collections.filter(c=>!c.parentId).length;
 const heroCovers=shuffled.slice(0,3).map((b,i)=>'<div class="hc hc'+(i+1)+' cover cover-thumbnail" data-cover-id="'+esc(b.id)+'" data-cover-title="'+esc(b.title)+'" role="img" aria-label="Portada: '+esc(b.title)+'"><div class="cover-placeholder" aria-hidden="true"></div></div>').join('');
 const total=books.length+' '+(books.length===1?'documento':'documentos')+(areaCount?' en '+areaCount+' '+(areaCount===1?'área temática':'áreas temáticas'):'');
 return '<section class="hero"><div class="hero-copy"><h1>Tu biblioteca musical</h1><p>Partituras, métodos, repertorio y bibliografía en un solo lugar. Buscá por título, autor o instrumento.</p><label class="hero-search">'+icon('search',20)+'<input id="hero-search" type="search" placeholder="¿Qué querés leer hoy?" autocomplete="off"></label><p class="hero-count">'+total+'</p></div>'+(heroCovers?'<div class="hero-art" aria-hidden="false">'+heroCovers+'</div>':'')+'</section>'+
 (areaCount?'<section class="sh-section"><div class="sh-head"><div><h2>Explorar por área</h2></div><button type="button" class="link-more" data-page="collections">Ver todas</button></div>'+homeAreaChips(12)+'</section>':'')+
 (recent.length?shelf('Últimas incorporaciones','Lo más reciente que se sumó a la biblioteca.',recent,'catalog','Ver todo el catálogo'):'<div class="empty-state">Todavía no hay documentos en la biblioteca.</div>')+
 (favBooks.length?shelf('Tus favoritos','',favBooks,'favorites','Ver todos'):'');
}
function collectionsPage(){
 const areas=collections.filter(c=>!c.parentId).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
 const sections=areas.map(area=>{
  const stats=areaStats(area),tiles=stats.children.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})).map(c=>{
   const count=books.filter(b=>b.collectionId===c.id).length;
   return '<article class="collection-tile"><button class="collection-open" data-collection="'+esc(c.id)+'"><b>'+esc(c.name)+'</b><small>'+count+' documentos</small><p>'+esc(c.description||'')+'</p></button>'+(canManageCatalog()?'<div class="collection-actions"><button class="small-action" data-edit-collection="'+esc(c.id)+'">Editar</button><button class="small-action danger" data-delete-collection="'+esc(c.id)+'">Eliminar</button></div>':'')+'</article>';
  }).join('');
  return '<details class="area-section" id="area-'+esc(area.id)+'"><summary class="area-section-summary"><div class="area-section-heading"><div><span aria-hidden="true">'+areaGlyph(area.name)+'</span><div><h2>'+esc(area.name)+'</h2><p>'+esc(area.description||'')+'</p></div></div><small>'+stats.count+' documentos · '+stats.children.length+' colecciones</small></div></summary><div class="collection-grid area-collection-grid">'+(tiles||'<p class="muted">Todavía no hay colecciones dentro de esta área.</p>')+'</div></details>';
 }).join('');
 return '<div class="heading collection-page-heading"><div><h1>Áreas y colecciones</h1><p>Explorá las grandes áreas temáticas y desplegá las colecciones específicas de cada una.</p></div><div class="collection-page-actions"><button type="button" class="secondary" id="toggle-all-areas">Expandir todas</button>'+(canManageCatalog()?'<button class="primary collection-add" id="add-collection">+ Nueva colección</button>':'')+'</div></div>'+sections;
}
function collectionModal(existing=null){
 const parents=collections.filter(x=>!x.parentId);
 if(existing&&!existing.parentId)return toast('Las áreas principales no se editan como colecciones individuales.');
 const m=document.createElement('div');m.className='modal-bg';
 const parentOptions=parents.map(p=>'<option value="'+esc(p.id)+'" '+(existing?.parentId===p.id?'selected':'')+'>'+esc(p.name)+'</option>').join('');
 m.innerHTML='<section class="modal user-modal"><header><b>'+(existing?'Editar colección':'Nueva colección')+'</b><button id="close" type="button">Cerrar</button></header><form id="collection-form"><label>Área principal<select name="parent_id" required><option value="">Elegí un área</option>'+parentOptions+'</select></label><label>Nombre<input name="name" maxlength="100" required value="'+esc(existing?.name||'')+'"></label><label>Descripción<textarea name="description" rows="3" maxlength="500">'+esc(existing?.description||'')+'</textarea></label><button class="primary">'+(existing?'Guardar cambios':'Crear colección')+'</button></form></section>';
 document.body.append(m);m.querySelector('#close').onclick=()=>m.remove();
 m.querySelector('#collection-form').onsubmit=async e=>{
  e.preventDefault();const data=new FormData(e.currentTarget),name=String(data.get('name')||'').trim(),description=String(data.get('description')||'').trim(),parentId=String(data.get('parent_id')||'').trim();
  if(!name)return toast('Ingresá un nombre.');
  if(!parentId||!parents.some(p=>p.id===parentId))return toast('Elegí un área principal válida.');
  const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+(existing?.id||crypto.randomUUID()).slice(0,8);
  const payload={name,description,slug,parent_id:parentId};
  const result=existing?await db.from('collections').update(payload).eq('id',existing.id):await db.from('collections').insert(payload);
  if(result.error)return toast('No se pudo guardar: '+result.error.message);
  m.remove();toast(existing?'Colección actualizada.':'Colección creada.');await loadUser(me);
 };
}
function addCollection(){if(canManageCatalog())collectionModal()}
function editCollection(id){const c=collections.find(x=>x.id===id);if(c&&canManageCatalog())collectionModal(c)}
async function deleteCollection(id){const c=collections.find(x=>x.id===id);if(!c||!canManageCatalog())return;if(!c.parentId)return toast('No se puede eliminar un área principal desde aquí.');const count=books.filter(b=>b.collectionId===id).length+pendingDocs.filter(b=>b.collectionId===id).length;if(!confirm('¿Eliminar la colección "'+c.name+'"'+(count?' y quitarla de '+count+' fichas':'')+'? Los libros y sus PDFs no se borrarán.'))return;const {error:moveError}=await db.from('documents').update({collection_id:null}).eq('collection_id',id);if(moveError)return toast('No se pudieron liberar los libros: '+moveError.message);const {error}=await db.from('collections').delete().eq('id',id);if(error)return toast('No se pudo eliminar: '+error.message);toast('Colección eliminada; los libros se conservaron.');await loadUser(me)}
function bookDetailPage(){
 const b=books.find(x=>x.id===selectedBookId);
 if(!b)return '<div class="empty-state"><p>No se encontró la ficha seleccionada.</p><button type="button" class="secondary" data-back-detail>Volver al catálogo</button></div>';
 const leaf=collections.find(x=>x.id===b.collectionId)||null,area=leaf?.parentId?collections.find(x=>x.id===leaf.parentId):leaf;
 const collectionPath=leaf?(area&&area.id!==leaf.id?area.name+' / '+leaf.name:leaf.name):'Sin colección asignada';
 const facts=[['Editorial',b.publisher||''],['Año',b.year||''],['Extensión',b.pageCount?b.pageCount+' páginas':''],['ISBN',b.isbn||''],['Tipo de documento',b.documentKind&&b.documentKind!=='unknown'?metadataKindLabel(b.documentKind):''],['Categoría registrada',b.category||'']].filter(x=>String(x[1]||'').trim());
 const factMarkup=facts.map(([key,value])=>'<div class="book-detail-fact"><dt>'+esc(key)+'</dt><dd>'+esc(value)+'</dd></div>').join('');
 const identifiers=(b.bibliographicIdentifiers||[]).filter(x=>x?.value&&!(x.type==='isbn'&&String(x.value)===String(b.isbn)));
 const identifierMarkup=identifiers.length?'<div class="book-detail-identifiers">'+identifiers.map(x=>'<span><b>'+esc(metadataIdentifierLabel(x.type))+':</b> '+esc(x.value)+'</span>').join('')+'</div>':'';
 const tags=Array.isArray(b.tags)?b.tags:[];
 const tagMarkup=tags.length?'<div class="book-detail-tags">'+tags.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'<p class="muted">No hay etiquetas registradas.</p>';
 const description=String(b.description||'').trim();
 return '<div class="book-detail-page"><div class="book-detail-toolbar"><button type="button" class="secondary" data-back-detail>← Volver</button><span>Ficha bibliográfica</span></div><section class="book-detail-hero"><div class="book-detail-cover cover cover-thumbnail" data-cover-id="'+esc(b.id)+'" data-cover-title="'+esc(b.title)+'" role="img" aria-label="Portada: '+esc(b.title)+'"><div class="cover-placeholder" aria-hidden="true"></div></div><div class="book-detail-intro"><span class="book-detail-kicker">DOCUMENTO DE LA BIBLIOTECA</span><h1>'+esc(b.title)+'</h1><p class="book-detail-author">'+esc(b.author||'Autor no indicado')+'</p><p class="book-detail-collection"><span>Área / colección</span><b>'+esc(collectionPath)+'</b></p><div class="book-detail-actions"><button type="button" class="primary" data-read-book="'+esc(b.id)+'">Leer PDF</button><button type="button" class="secondary book-detail-download" data-download-book="'+esc(b.id)+'" title="Descargar PDF">'+icon('download',18)+'<span>Descargar PDF</span></button><button type="button" class="secondary" data-detail-fav="'+esc(b.id)+'">'+(favs.has(b.id)?'En favoritos':'Agregar a favoritos')+'</button>'+(canManageCatalog()?'<button type="button" class="secondary" data-edit-detail="'+esc(b.id)+'">Editar ficha</button>':'')+'</div></div></section><div class="book-detail-grid"><section class="book-detail-section"><h2>Datos bibliográficos</h2>'+(factMarkup?'<dl class="book-detail-facts">'+factMarkup+'</dl>':'<p class="muted">Todavía no hay datos bibliográficos adicionales registrados.</p>')+identifierMarkup+'</section><section class="book-detail-section"><h2>Descripción</h2><p class="book-detail-description">'+(description?esc(description):'No hay una descripción registrada para este documento.')+'</p></section><section class="book-detail-section"><h2>Etiquetas registradas</h2><p class="book-detail-note">Las etiquetas actuales todavía están en proceso de revisión bibliográfica.</p>'+tagMarkup+'</section></div><div class="book-detail-bottom"><button type="button" class="secondary" data-back-detail>← Volver a los resultados</button><button type="button" class="primary" data-read-book="'+esc(b.id)+'">Abrir documento PDF</button></div></div>';
}
function catalogPageContent(list){
 let title=page==='favorites'?'Mis favoritos':'Todos los libros';
 const selected=collections.find(c=>c.id===filterCollection);
 if(selected)title=(selected.parentId?'Colección: ':'Área: ')+selected.name;
 else if(filterCategory)title='Categoría: '+filterCategory;
 return '<div class="heading catalog-heading"><div><h1>'+esc(title)+'</h1></div><span class="tag" data-results-count>'+list.length+' libros</span></div>'+catalogFilterSummary(list.length)+catalogControls()+'<div class="'+(viewMode==='list'?'book-list':'grid')+'" style="--book-min-width:'+({2:215,3:185,4:160,5:140}[density]||185)+'px">'+list.map(card).join('')+'</div><p class="footnote">'+(live?'Acceso a documentos autorizados por tu cuenta.':'PDF ficticios de demostración.')+'</p>';
}
function settingsPage(){
 const drafts=pendingDocs.length,areaCount=collections.filter(x=>!x.parentId).length;
 return '<div class="heading"><div><h1>Configuración</h1><p>Preferencias de presentación para esta biblioteca en este navegador.</p></div></div><section class="settings-stats"><div><span>Documentos publicados</span><b>'+books.length+'</b></div><div><span>Borradores privados</span><b>'+drafts+'</b></div><div><span>Áreas temáticas</span><b>'+areaCount+'</b></div></section><form class="panel settings-panel" id="ui-preferences-form"><div class="settings-panel-heading"><div><h2>Preferencias de visualización</h2><p>Definí cómo se abre el catálogo y cómo se ordenan inicialmente los documentos.</p></div></div><div class="settings-preference-grid"><label>Apariencia<select name="theme"><option value="light" '+(themeMode==='light'?'selected':'')+'>Clara</option><option value="dark" '+(themeMode==='dark'?'selected':'')+'>Oscura</option></select></label><label>Presentación del catálogo<select name="viewMode"><option value="grid" '+(viewMode==='grid'?'selected':'')+'>Cuadrícula</option><option value="list" '+(viewMode==='list'?'selected':'')+'>Lista</option></select></label><label>Densidad de la cuadrícula<select name="density"><option value="2" '+(density===2?'selected':'')+'>Cómoda</option><option value="3" '+(density===3?'selected':'')+'>Normal</option><option value="4" '+(density===4?'selected':'')+'>Compacta</option><option value="5" '+(density===5?'selected':'')+'>Muy compacta</option></select></label><label>Orden inicial<select name="sortBy"><option value="title" '+(sortBy==='title'?'selected':'')+'>Título</option><option value="year" '+(sortBy==='year'?'selected':'')+'>Año de publicación</option><option value="pages" '+(sortBy==='pages'?'selected':'')+'>Extensión</option></select></label><label>Dirección del orden<select name="sortDir"><option value="asc" '+(sortDir==='asc'?'selected':'')+'>Ascendente</option><option value="desc" '+(sortDir==='desc'?'selected':'')+'>Descendente</option></select></label></div><div class="settings-actions"><button class="primary" type="submit">Guardar preferencias</button><button class="secondary" type="button" id="reset-preferences">Restablecer valores iniciales</button></div><p class="settings-note">Las preferencias se guardan en este navegador; no modifican la cuenta ni los datos de los libros.</p></form><details class="maintenance-panel"><summary>Mantenimiento de la biblioteca</summary><div class="maintenance-content"><section><h3>Almacenamiento privado</h3><p>Los documentos se conservan en el almacenamiento privado y se entregan mediante acceso autenticado.</p></section><section><h3>Miniaturas de portada</h3><p>Generá desde este navegador las miniaturas que todavía no estén almacenadas. Las ya guardadas no se vuelven a generar.</p><button class="secondary" id="generate-thumbnails" '+(thumbnailBatchRunning?'disabled':'')+'>Generar miniaturas faltantes</button><progress id="thumbnail-batch-progress" value="0" max="1" style="width:100%;height:9px"></progress><p class="muted" id="thumbnail-batch-status">'+(thumbnailBatchRunning?'Procesamiento en curso…':'Listo para revisar y generar miniaturas faltantes.')+'</p></section><section><h3>Metadatos bibliográficos</h3><p>Los nuevos documentos se identifican al subirlos. Las coincidencias incompletas o dudosas se revisan desde Administrar libros antes de publicarse.</p><button type="button" class="secondary" data-page="books">Ir a Administrar libros</button></section></div></details>';
}
function saveUiPreferences(event){
 event.preventDefault();
 const data=new FormData(event.currentTarget),next={
  theme:data.get('theme')==='dark'?'dark':'light',
  viewMode:['grid','list'].includes(String(data.get('viewMode')))?String(data.get('viewMode')):'grid',
  density:[2,3,4,5].includes(Number(data.get('density')))?Number(data.get('density')):3,
  sortBy:['title','year','pages'].includes(String(data.get('sortBy')))?String(data.get('sortBy')):'title',
  sortDir:data.get('sortDir')==='desc'?'desc':'asc'
 };
 themeMode=next.theme;viewMode=next.viewMode;density=next.density;sortBy=next.sortBy;sortDir=next.sortDir;
 document.documentElement.dataset.theme=themeMode;
 try{
  localStorage.setItem('mbd-ui-preferences',JSON.stringify(next));
  localStorage.setItem('mbd-theme',themeMode);
  toast('Preferencias guardadas.');
 }catch(error){toast('Preferencias aplicadas, pero el navegador no permitió guardarlas.')}
 render();
}
function resetUiPreferences(){
 const defaults={theme:'light',viewMode:'grid',density:3,sortBy:'title',sortDir:'asc'};
 themeMode=defaults.theme;viewMode=defaults.viewMode;density=defaults.density;sortBy=defaults.sortBy;sortDir=defaults.sortDir;
 try{localStorage.removeItem('mbd-ui-preferences');localStorage.setItem('mbd-theme','light')}catch{}
 document.documentElement.dataset.theme=themeMode;
 render();toast('Preferencias restablecidas.');
}
function institutionalLibraryPlaceholder(){
 return `<div class="heading institutional-module-heading"><div><span class="institutional-eyebrow">BIBLIOTECA INSTITUCIONAL</span><h1>Catálogo físico</h1><p>Inventario de los ejemplares disponibles en la biblioteca presencial.</p></div><span class="module-status">Módulo en preparación</span></div>
 <section class="panel institutional-placeholder">
  <div class="institutional-placeholder-lead"><b>La biblioteca física tendrá su propio catálogo.</b><p>Este espacio permitirá registrar libros y ejemplares sin subir PDFs ni modificar el catálogo digital. La biblioteca digital y la física quedarán vinculadas, pero conservarán sus inventarios independientes.</p></div>
  <div class="institutional-placeholder-grid">
   <article class="institutional-placeholder-card"><span class="institutional-card-number">01</span><h2>Carga textual</h2><p>Agregar títulos por línea, completar los datos bibliográficos o importar un listado tabular.</p><small>Se contemplará la carga masiva y la edición individual.</small></article>
   <article class="institutional-placeholder-card"><span class="institutional-card-number">02</span><h2>Ejemplares y signaturas</h2><p>Registrar varias unidades de una misma obra, cada una con su propio código, sufijo y estado de conservación.</p><small>Ejemplo: 180-1, 180-2, 180-3 y 180-180B.</small></article>
   <article class="institutional-placeholder-card"><span class="institutional-card-number">03</span><h2>Vinculación bibliográfica</h2><p>El sistema propondrá coincidencias con la biblioteca digital y permitirá confirmarlas o rechazarlas.</p><small>Las coincidencias inequívocas por identificador podrán asociarse automáticamente.</small></article>
  </div>
  <div class="institutional-placeholder-note"><b>Próxima etapa</b><span>La pantalla todavía no guarda registros. Se habilitará cuando terminemos de acordar con la bibliotecaria los campos y el formato de inventario.</span></div>
 </section>`;
}
function digitizationRequestsPlaceholder(){
 return `<div class="heading institutional-module-heading"><div><span class="institutional-eyebrow">BIBLIOTECA INSTITUCIONAL</span><h1>Digitalizaciones</h1><p>Seguimiento de pedidos para incorporar materiales del inventario físico al catálogo digital.</p></div><span class="module-status">Módulo en preparación</span></div>
 <section class="panel institutional-placeholder">
  <div class="institutional-placeholder-lead"><b>Una bandeja compartida para las solicitudes.</b><p>Los pedidos de digitalización podrán referirse a una obra completa o a un tomo/ejemplar específico. La bandeja será visible para Administración y Bibliotecario/a institucional.</p></div>
  <div class="digitization-flow">
   <div><span>01</span><b>Recibida</b><small>El pedido ingresó a la bandeja.</small></div>
   <div><span>02</span><b>En revisión</b><small>Se verifica el material y su disponibilidad.</small></div>
   <div><span>03</span><b>Aprobada</b><small>Se autoriza su incorporación al proceso.</small></div>
   <div><span>04</span><b>En proceso</b><small>Se prepara el material para digitalizar.</small></div>
   <div><span>05</span><b>Completada</b><small>El documento ya está en la biblioteca digital.</small></div>
  </div>
  <div class="institutional-placeholder-note"><b>Próxima etapa</b><span>Esta bandeja es una maqueta de la futura gestión. Todavía no recibe peticiones ni genera notificaciones reales.</span></div>
 </section>`;
}
function content(){
 if(page==='profesorado')return profesorado.page();
 if(page==='profesoradoAdmin'&&(hasRole('admin')||hasRole('teacher')))return profesorado.adminPage();
 if((page==='institutionalLibrary'||page==='digitizationRequests')&&(hasRole('admin')||hasRole('institutional_librarian')))return page==='institutionalLibrary'?institutionalLibraryPlaceholder():digitizationRequestsPlaceholder();
 if(page==='account')return accountPage();
  if(page==='benefits')return benefitsPage();
 if(page==='bookDetail')return bookDetailPage();
 if(page==='upload'&&hasRole('admin'))return uploadPage();
 if(page==='installers'&&hasRole('admin'))return installersPage();
 if((page==='books'||page==='pending')&&(hasRole('admin')||hasRole('editor')))return booksPage();
 if(page==='users'&&hasRole('admin'))return usersPage();
 if(page==='settings'&&hasRole('admin'))return settingsPage();
 if(page==='collections')return collectionsPage();
 if(page==='home')return homePage();
 return catalogPageContent(filtered());
}
function render(){const pageLabel=({home:'Inicio',catalog:'Todos los libros',favorites:'Favoritos',collections:'Colecciones',bookDetail:'Ficha bibliográfica',account:'Mi cuenta',institutionalLibrary:'Catálogo físico',digitizationRequests:'Digitalizaciones',users:'Usuarios',books:'Administrar libros',upload:'Subir PDFs',installers:'Subir instaladores',settings:'Configuración',pending:'Metadatos pendientes',profesorado:'Profesorado',profesoradoAdmin:hasRole('teacher')&&!hasRole('admin')?'Mis materias':'Bibliografía del Profesorado',benefits:'Beneficios'})[page]||'Biblioteca';window.__BIBLIOTECA_READY__=true;root.innerHTML=(live?'':'<div class="demo-strip">Modo demostración · sin autenticación real</div>')+'<main class="main">'+shellHeader()+'<section class="page">'+content()+'</section></main>'+shellTabs();document.querySelectorAll('[data-page]').forEach(x=>x.onclick=()=>{page=x.dataset.page;render()});document.querySelector('#logout').onclick=signOut;bindShellExtras();bindNotificationActions();document.querySelector('#theme-toggle').onclick=toggleTheme;document.querySelector('#generate-thumbnails')?.addEventListener('click',runThumbnailBatch);document.querySelector('#search').oninput=e=>{query=e.target.value;if((page==='home'||page==='bookDetail')&&query.trim()){page='catalog';filterCollection='';filterCategory='';filterTags.clear();render();const input=document.querySelector('#search');input?.focus();if(input)input.setSelectionRange(query.length,query.length);return}if(page!=='home')refreshFilteredBooks();if(page==='books'||page==='pending')bindBookManagement()};document.querySelectorAll('[data-cat]').forEach(x=>x.onclick=()=>{page='catalog';filterCategory=x.dataset.cat;filterCollection='';render()});document.querySelector('#add')?.addEventListener('click',addUser);document.querySelector('#account-form')?.addEventListener('submit',saveAccount);document.querySelector('#ui-preferences-form')?.addEventListener('submit',saveUiPreferences);document.querySelector('#reset-preferences')?.addEventListener('click',resetUiPreferences);document.querySelector('#sort-by')?.addEventListener('change',e=>{sortBy=e.target.value;render()});document.querySelector('#sort-dir')?.addEventListener('click',()=>{sortDir=sortDir==='asc'?'desc':'asc';render()});document.querySelector('#view-mode')?.addEventListener('change',e=>{viewMode=e.target.value;render()});document.querySelector('#density')?.addEventListener('change',e=>{density=Number(e.target.value);render()});document.querySelector('#filter-collection')?.addEventListener('change',e=>{filterCollection=e.target.value;render()});document.querySelector('#filter-category')?.addEventListener('change',e=>{filterCategory=e.target.value;render()});document.querySelector('[data-tag-filter-toggle]')?.addEventListener('click',e=>{const control=e.currentTarget.closest('.tag-filter-control'),menu=control.querySelector('.tag-filter-menu'),opening=menu.hidden;menu.hidden=!opening;control.classList.toggle('is-open',opening);e.currentTarget.setAttribute('aria-expanded',String(opening))});document.querySelectorAll('[data-tag-filter]').forEach(input=>input.onchange=()=>{input.checked?filterTags.add(input.value):filterTags.delete(input.value);refreshFilteredBooks()});document.querySelector('[data-clear-tag-filters]')?.addEventListener('click',()=>{filterTags.clear();refreshFilteredBooks()});document.querySelectorAll('[data-collection]').forEach(x=>x.onclick=()=>{page='catalog';filterCollection=x.dataset.collection;render()});document.querySelector('#add-collection')?.addEventListener('click',addCollection);document.querySelectorAll('[data-edit-collection]').forEach(x=>x.onclick=()=>editCollection(x.dataset.editCollection));document.querySelectorAll('[data-delete-collection]').forEach(x=>x.onclick=()=>deleteCollection(x.dataset.deleteCollection));document.querySelector('[data-clear-filters]')?.addEventListener('click',()=>{filterCollection='';filterCategory='';filterTags.clear();query='';render()});document.querySelector('#upload-form')?.addEventListener('submit',uploadMultiple);
document.querySelector('#installer-form')?.addEventListener('submit',uploadInstallers);
document.querySelector('#installer-files')?.addEventListener('change',e=>{if(!installerUploadInProgress)setInstallerSelection(e.target.files)});
document.querySelector('#installer-refresh')?.addEventListener('click',refreshInstallerList);
const installerDrop=document.querySelector('#installer-drop');
if(installerDrop){
 const hasInstallerFiles=e=>!!e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files');
 installerDrop.addEventListener('dragenter',e=>{if(!hasInstallerFiles(e))return;e.preventDefault();installerDrop.classList.add('dragging')});
 installerDrop.addEventListener('dragover',e=>{if(!hasInstallerFiles(e))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';installerDrop.classList.add('dragging')});
 installerDrop.addEventListener('dragleave',e=>{if(!hasInstallerFiles(e)||installerDrop.contains(e.relatedTarget))return;installerDrop.classList.remove('dragging')});
 installerDrop.addEventListener('drop',e=>{if(!hasInstallerFiles(e))return;e.preventDefault();e.stopPropagation();installerDrop.classList.remove('dragging');if(!installerUploadInProgress)setInstallerSelection(e.dataTransfer.files)});
}
if(document.querySelector('#installer-list'))void refreshInstallerList();document.querySelector('#upload-files')?.addEventListener('change',e=>{if(uploadInProgress)return;setUploadSelection(e.target.files)});const drop=document.querySelector('#upload-drop');if(drop){const hasFiles=e=>!!e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files');drop.addEventListener('dragenter',e=>{if(!hasFiles(e))return;e.preventDefault();drop.classList.add('dragging')});drop.addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';drop.classList.add('dragging')});drop.addEventListener('dragleave',e=>{if(!hasFiles(e))return;if(drop.contains(e.relatedTarget))return;drop.classList.remove('dragging')});drop.addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();e.stopPropagation();drop.classList.remove('dragging');if(uploadInProgress)return;const files=Array.from(e.dataTransfer.files||[]);if(!files.length)return toast('No se detectaron archivos en el arrastre.');setUploadSelection(files,{syncInput:true})})}document.querySelectorAll('[data-edit-doc]').forEach(x=>x.onclick=()=>editDocumentMetadata(x.dataset.editDoc));document.querySelectorAll('[data-edit-book]').forEach(x=>x.onclick=()=>editDocumentMetadata(x.dataset.editBook));document.querySelectorAll('[data-delete-book]').forEach(x=>x.onclick=()=>deleteDocument(x.dataset.deleteBook));document.querySelectorAll('[data-analyze-doc]').forEach(x=>x.onclick=async()=>{try{await analyzeStoredDocument(x.dataset.analyzeDoc,true);await loadUser(me)}catch(e){toast('No se pudo analizar: '+e.message)}});document.querySelectorAll('[data-curriculum-subject]').forEach(x=>x.onclick=()=>profesorado.openSubject(x.dataset.curriculumSubject));document.querySelectorAll('[data-curriculum-manage]').forEach(x=>x.onclick=()=>profesorado.openManager(x.dataset.curriculumManage));document.querySelectorAll('[data-edit-user]').forEach(x=>x.onclick=()=>editUser(x.dataset.editUser));document.querySelectorAll('[data-teacher-subjects]').forEach(x=>x.onclick=()=>manageTeacherSubjects(x.dataset.teacherSubjects));document.querySelectorAll('[data-delete-user]').forEach(x=>x.onclick=()=>deleteUser(x.dataset.deleteUser));document.querySelectorAll('[data-back-detail]').forEach(x=>x.onclick=()=>{page=bookReturnPage;selectedBookId='';render()});
document.querySelectorAll('[data-read-book]').forEach(x=>x.onclick=()=>openBook(x.dataset.readBook));
document.querySelectorAll('[data-edit-detail]').forEach(x=>x.onclick=()=>editDocumentMetadata(x.dataset.editDetail));
document.querySelectorAll('[data-detail-fav]').forEach(x=>x.onclick=()=>void toggleFavorite(x.dataset.detailFav));
document.querySelector('#toggle-all-areas')?.addEventListener('click',e=>{const groups=[...document.querySelectorAll('.area-section')],expand=groups.some(x=>!x.open);groups.forEach(x=>x.open=expand);e.currentTarget.textContent=expand?'Contraer todas':'Expandir todas'});
bindCatalogFilterActions();bindBooks();if(page==='books'||page==='pending')bindBookManagement();bindBenefitActions()}
function bindBooks(){document.querySelectorAll('[data-detail]').forEach(x=>x.onclick=()=>{const id=x.dataset.detail;if(!id)return;bookReturnPage=page==='bookDetail'?'catalog':page;selectedBookId=id;page='bookDetail';render()});document.querySelectorAll('[data-open]').forEach(x=>x.onclick=()=>openBook(x.dataset.open));document.querySelectorAll('[data-download-book]').forEach(x=>x.onclick=()=>void downloadBook(x.dataset.downloadBook));document.querySelectorAll('[data-fav]').forEach(x=>x.onclick=()=>void toggleFavorite(x.dataset.fav));document.querySelectorAll('[data-tags-toggle]').forEach(x=>x.onclick=()=>{const panel=x.nextElementSibling,opening=panel.hidden;panel.hidden=!opening;x.setAttribute('aria-expanded',String(opening));x.textContent=opening?'⌑ Ocultar etiquetas':'⌑ Etiquetas'});bindCoverThumbnails()}
function applyCoverThumbnail(id,imageUrl){
 document.querySelectorAll('[data-cover-id]').forEach(node=>{
  if(node.dataset.coverId!==id)return;
  const image=document.createElement('img');image.className='cover-image';image.alt='Portada de '+(node.dataset.coverTitle||'libro');image.decoding='async';image.loading='lazy';image.src=imageUrl;
  node.replaceChildren(image);node.classList.add('cover-loaded');
 });
}
function enqueueCoverThumbnail(node){
 const id=node.dataset.coverId;if(!id)return;
 queueCoverThumbnail(id).catch(error=>console.info('Cover thumbnail queue failed:',error?.message||error));
}
function queueCoverThumbnail(id){
 if(!id||coverThumbnailFailed.has(id))return Promise.resolve(false);
 if(coverThumbnailCache.has(id)){applyCoverThumbnail(id,coverThumbnailCache.get(id));return Promise.resolve(true)}
 if(coverThumbnailPromises.has(id))return coverThumbnailPromises.get(id);
 const record=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);
 if(!live||!record||record.provider!=='r2'||!c.pdfGatewayUrl)return Promise.resolve(false);
 coverThumbnailPending.add(id);
 let resolveJob;const promise=new Promise(resolve=>{resolveJob=resolve});
 coverThumbnailPromises.set(id,promise);coverQueue.push({id,resolve:resolveJob});drainCoverQueue();return promise;
}
function bindCoverThumbnails(){
 if(coverObserver){coverObserver.disconnect();coverObserver=null}
 const nodes=[...document.querySelectorAll('[data-cover-id]')];if(!nodes.length)return;
 if(typeof IntersectionObserver==='undefined'){nodes.forEach(enqueueCoverThumbnail);return}
 coverObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){if(!entry.isIntersecting)continue;coverObserver.unobserve(entry.target);enqueueCoverThumbnail(entry.target)}
 },{rootMargin:'320px 0px'});
 for(const node of nodes){
  const cached=coverThumbnailCache.get(node.dataset.coverId);
  if(cached){applyCoverThumbnail(node.dataset.coverId,cached);continue}
  if(coverThumbnailFailed.has(node.dataset.coverId))continue;
  coverObserver.observe(node);
 }
}
async function renderCoverThumbnail(id){
 const epoch=coverSessionEpoch;
 try{
  const record=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);
  if(!record||record.provider!=='r2'||!c.pdfGatewayUrl)return false;
  const {data:{session},error}=await db.auth.getSession();
  if(error)throw error;if(!session?.access_token)throw new Error('Session unavailable for cover loading');
  const gateway=c.pdfGatewayUrl.replace(/\/+$/,'');
  const saved=await fetch(gateway+'/thumbnail/'+encodeURIComponent(id)+'?v=420x580',{cache:'no-store',headers:{Authorization:'Bearer '+session.access_token}});
  if(saved.status===404){coverThumbnailFailed.add(id);return false}
  if(!saved.ok)throw new Error('Thumbnail request failed · HTTP '+saved.status);
  const blob=await saved.blob();if(epoch!==coverSessionEpoch)return false;
  const imageUrl=URL.createObjectURL(blob);coverThumbnailCache.set(id,imageUrl);applyCoverThumbnail(id,imageUrl);return true;
 }catch(error){
  if(epoch===coverSessionEpoch){coverThumbnailFailed.add(id);console.info('Cover thumbnail unavailable for '+id+':',error?.message||error)}
  return false;
 }
}


async function createThumbnailFromPdf(pdfjs,record,token,gateway,onPhase=()=>{}){
 const id=record.id,endpoint=gateway+'/thumbnail/'+encodeURIComponent(id)+'?v=420x580&force=1';
 const authorization={Authorization:'Bearer '+token};
 const notify=(phase,renderMode=null)=>{try{onPhase(phase,renderMode)}catch{}};
 notify('descargando y analizando PDF');
 const loadingTask=pdfjs.getDocument({
  url:gateway+'/pdf/'+encodeURIComponent(id),
  httpHeaders:authorization,
  withCredentials:false,
  wasmUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/wasm/',
  isEvalSupported:false,
  disableWorkerRendering:true
 });
 let pdf=null,page=null,canvas=null,renderMonitor=null;
 try{
  pdf=await loadingTask.promise;
  const pagesToTry=Math.min(4,Math.max(1,Number(pdf.numPages)||1));
  let renderedPageNumber=0;
  for(let pageNumber=1;pageNumber<=pagesToTry;pageNumber++){
   notify('comprobando página '+pageNumber+' de '+pagesToTry);
   page=await pdf.getPage(pageNumber);
   const base=page.getViewport({scale:1});
   const scale=Math.min(420/base.width,580/base.height,1.2);
   const viewport=page.getViewport({scale});
   const width=Math.max(1,Math.ceil(viewport.width));
   const height=Math.max(1,Math.ceil(viewport.height));
   canvas=document.createElement('canvas');
   canvas.width=width;canvas.height=height;
   const context=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
   if(!context)throw new Error('No se pudo crear el contexto de dibujo de la miniatura.');
   context.fillStyle='rgb(255,255,255)';
   context.fillRect(0,0,width,height);
   notify('preparando renderizado');
   const renderTask=page.render({
    canvas,
    viewport,
    background:'rgb(255,255,255)'
   });
   const reportRendererMode=()=>notify('renderizando',renderTask.isWorkerRendering?'worker':'principal');
   reportRendererMode();
   renderMonitor=setInterval(reportRendererMode,100);
   try{
    await renderTask.promise;
   }finally{
    if(renderMonitor!==null)clearInterval(renderMonitor);
    renderMonitor=null;
   }
   notify('validando contenido de página '+pageNumber);
   const pixels=context.getImageData(0,0,width,height).data;
   let visiblePixels=0;
   const minVisiblePixels=Math.max(60,Math.floor(width*height*0.00008));
   for(let offset=0;offset<pixels.length;offset+=4){
    if(pixels[offset]<248||pixels[offset+1]<248||pixels[offset+2]<248){
     visiblePixels++;
     if(visiblePixels>=minVisiblePixels)break;
    }
   }
   if(visiblePixels>=minVisiblePixels){
    renderedPageNumber=pageNumber;
    break;
   }
   try{page.cleanup()}catch{}
   page=null;
   canvas.width=0;canvas.height=0;canvas=null;
  }
  if(!renderedPageNumber||!canvas||!page){
   throw new Error('Las primeras '+pagesToTry+' páginas están vacías; no se guardó una miniatura blanca.');
  }
  notify('codificando JPEG de página '+renderedPageNumber);
  const blob=await new Promise((resolve,reject)=>{
   canvas.toBlob(value=>value?resolve(value):reject(new Error('No se pudo codificar la miniatura JPEG.')),'image/jpeg',0.82);
  });
  if(blob.size>512*1024)throw new Error('La miniatura supera el límite de 512 KiB.');
  if(blob.size<1024)throw new Error('La miniatura resultante es demasiado pequeña; se rechazó para evitar guardar una imagen vacía.');
  notify('subiendo a R2');
  const uploaded=await fetch(endpoint,{
   method:'PUT',
   headers:{...authorization,'Content-Type':'image/jpeg'},
   body:blob
  });
  if(!uploaded.ok)throw new Error((await uploaded.text())||('No se pudo guardar la miniatura · HTTP '+uploaded.status));
  const result=await uploaded.json();
  const {error:flagError}=await db.from('documents').update({has_thumbnail:true}).eq('id',id);
  if(flagError)throw flagError;
  const cached=coverThumbnailCache.get(id);if(cached)URL.revokeObjectURL(cached);
  coverThumbnailCache.delete(id);coverThumbnailFailed.delete(id);
  return result.alreadyExists?'skipped':'created';
 }finally{
  if(renderMonitor!==null)clearInterval(renderMonitor);
  try{page?.cleanup()}catch{}
  if(pdf){try{await pdf.destroy()}catch{}}
  else{try{await loadingTask.destroy()}catch{}}
  if(canvas){canvas.width=0;canvas.height=0}
 }
}
async function runThumbnailBatch(){
 if(thumbnailBatchRunning)return;
 if(!hasRole('admin')||!live||!db||!c.pdfGatewayUrl)return toast('Esta tarea requiere una sesión real de administrador.');
 const setStatus=value=>{const el=document.querySelector('#thumbnail-batch-status');if(el)el.textContent=value};
 const setProgress=(value,max)=>{const el=document.querySelector('#thumbnail-batch-progress');if(el){if(max!==undefined)el.max=max;el.value=value}};
 const setButton=(disabled,label)=>{const el=document.querySelector('#generate-thumbnails');if(el){el.disabled=disabled;el.textContent=label}};
 const {data:documents,error:documentsError}=await db.from('documents')
  .select('id,title,provider,upload_status,has_thumbnail')
  .eq('provider','r2').eq('upload_status','stored').eq('has_thumbnail',false)
  .order('created_at',{ascending:true});
 if(documentsError)return toast('No se pudo consultar la cola de miniaturas: '+documentsError.message);
 if(!documents?.length)return toast('Todos los PDFs guardados ya tienen miniatura.');

 thumbnailBatchRunning=true;
 setButton(true,'Procesando…');
 setProgress(0,documents.length);
 const workerCount=Math.min(4,documents.length);
 let completed=0,created=0,skipped=0,failed=0,nextIndex=0;
 let maxActiveJobs=0,maxWorkerRenderers=0,maxMainRenderers=0,renderAttempts=0;
 const errors=[],activeJobs=new Map();
 const updateStatus=()=>{
  const active=[...activeJobs.values()];
  const count=phase=>active.filter(job=>job.phase===phase).length;
  const rendering=active.filter(job=>job.phase==='renderizando');
  const workerRenderers=rendering.filter(job=>job.renderMode==='worker').length;
  const mainRenderers=rendering.filter(job=>job.renderMode==='principal').length;
  const startingRenderers=rendering.filter(job=>job.renderMode===null).length;
  const pdfWork=count('descargando y analizando PDF');
  const checking=count('comprobando miniatura');
  const preparing=count('preparando renderizado');
  const encoding=count('codificando JPEG');
  const uploading=count('subiendo a R2');
  maxActiveJobs=Math.max(maxActiveJobs,active.length);
  maxWorkerRenderers=Math.max(maxWorkerRenderers,workerRenderers);
  maxMainRenderers=Math.max(maxMainRenderers,mainRenderers);
  setStatus(
   completed+' / '+documents.length+' · '+created+' generadas · '+skipped+' ya existentes · '+failed+' errores'+
   ' | Activas '+active.length+'/'+workerCount+
   ' · PDF '+pdfWork+
   ' · Renderer Worker '+workerRenderers+
   ' · hilo principal '+mainRenderers+
   (startingRenderers?' · iniciando render '+startingRenderers:'')+
   (checking?' · verificando '+checking:'')+
   (preparing?' · preparando '+preparing:'')+
   (encoding?' · JPEG '+encoding:'')+
   (uploading?' · subiendo '+uploading:'')
  );
 };
 updateStatus();
 try{
  const {data:{session},error}=await db.auth.getSession();
  if(error)throw error;
  if(!session?.access_token)throw new Error('La sesión de administrador expiró.');
  let gateway=c.pdfGatewayUrl;while(gateway.endsWith('/'))gateway=gateway.slice(0,-1);
  const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs');
  const pdfjsBase='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
  pdfjs.GlobalWorkerOptions.workerSrc=pdfjsBase+'build/pdf.worker.min.mjs';
  pdfjs.GlobalWorkerOptions.rendererSrc=pdfjsBase+'build/pdf.renderer.min.mjs';
  const worker=async()=>{
   while(true){
    const index=nextIndex++;
    if(index>=documents.length)return;
    const record=documents[index],id=record.id;
    activeJobs.set(id,{phase:'comprobando miniatura',renderMode:null,renderStarted:false});
    updateStatus();
    try{
     const result=await createThumbnailFromPdf(pdfjs,record,session.access_token,gateway,(phase,renderMode)=>{
      const job=activeJobs.get(id);if(!job)return;
      if(phase==='renderizando'&&!job.renderStarted){job.renderStarted=true;renderAttempts++}
      job.phase=phase;job.renderMode=renderMode;
      updateStatus();
     });
     if(result==='created')created++;else skipped++;
    }catch(error){
     failed++;errors.push({title:record.title||id,message:String(error?.message||error)});
     console.error('Thumbnail batch failed for '+id,error);
    }finally{
     activeJobs.delete(id);
     completed++;
     setProgress(completed);
     updateStatus();
    }
   }
  };
  await Promise.all(Array.from({length:workerCount},()=>worker()));
  const rendererSummary=renderAttempts===0
   ? 'No hubo PDFs que necesitaran renderizado'
   : maxWorkerRenderers>0
    ? 'pico de '+maxWorkerRenderers+' Renderer Workers simultáneos'+(maxMainRenderers?' y '+maxMainRenderers+' renderizados en hilo principal':'')
    : 'PDF.js recurrió al hilo principal en los '+renderAttempts+' renderizados';
  const summary='Finalizado: '+created+' miniaturas generadas, '+skipped+' ya existentes y '+failed+' errores. Pico: '+maxActiveJobs+'/'+workerCount+' PDFs simultáneos; '+rendererSummary+'.';
  setStatus(summary+(errors.length?' Primer error: '+errors[0].title+' · '+errors[0].message:''));
  toast('Lote finalizado: '+created+' generadas, '+skipped+' existentes y '+failed+' errores.');
 }catch(error){
  setStatus('El proceso se interrumpió: '+String(error?.message||error)+' · Las miniaturas ya subidas permanecen guardadas.');
  toast('No se pudo completar el procesamiento: '+String(error?.message||error));
 }finally{
  thumbnailBatchRunning=false;
  setButton(false,'Generar miniaturas faltantes');
 }
}
function drainCoverQueue(){
 while(coverWorkers<4&&coverQueue.length){
  const job=coverQueue.shift();coverWorkers++;
  renderCoverThumbnail(job.id).then(result=>job.resolve(result)).catch(()=>job.resolve(false)).finally(()=>{
   coverThumbnailPending.delete(job.id);coverThumbnailPromises.delete(job.id);coverWorkers--;drainCoverQueue();
  });
 }
}
async function downloadBook(id){
 const b=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);if(!b)return;
 const safeName=metadataTitleClean(b.title||'documento').replace(/[\\/:*?"<>|]+/g,'_').trim()||'documento';
 const filename=(safeName.toLowerCase().endsWith('.pdf')?safeName:safeName+'.pdf').slice(0,180);
 if(!live||b.provider==='demo'){
  if(!b.path)return toast('Archivo aun no asociado');
  const link=document.createElement('a');link.href=b.path;link.download=filename;link.rel='noopener';link.style.display='none';document.body.append(link);link.click();link.remove();return;
 }
 if(b.provider!=='r2')return toast('Proveedor de documento no compatible');
 if(b.uploadStatus&&b.uploadStatus!=='stored')return toast('Este PDF todavía no está disponible para descarga.');
 const base=String(c.pdfNativeGatewayUrl||'').replace(/\/+$/,'');
 if(!base)return toast('Falta configurar el servicio de descargas PDF.');
 try{
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)return login('Tu sesión expiró. Inicia sesión nuevamente.');
  if(!me?.id)return login('Debes iniciar sesión para descargar documentos.');
  const response=await fetch(base+'/ticket/'+encodeURIComponent(id)+'?download=1',{method:'POST',headers:{Authorization:'Bearer '+session.access_token}});
  const body=await response.text();let ticketData={};try{ticketData=JSON.parse(body)}catch{}
  if(!response.ok||!ticketData.url)throw new Error(ticketData.error||ticketData.message||body||('Respuesta HTTP '+response.status));
  // Navegación en un iframe invisible: descarga el adjunto sin abrir una pestaña nueva.
  const frame=document.createElement('iframe');
  frame.title='Descarga de documento';
  frame.setAttribute('aria-hidden','true');
  frame.tabIndex=-1;
  frame.style.cssText='position:fixed;left:-10px;bottom:-10px;width:1px;height:1px;opacity:0;pointer-events:none;border:0;';
  document.body.append(frame);
  frame.src=ticketData.url;
  window.setTimeout(()=>frame.remove(),180000);
 }catch(error){
  console.error('PDF download ticket failed:',error);
  toast('No se pudo preparar la descarga. '+String(error?.message||error).slice(0,180));
 }
}
async function openBook(id){
  const b=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);if(!b)return;
  history.unshift(id);
  if(!live||b.provider==='demo'){
    const url=b.path;
    if(!url)return toast('Archivo aun no asociado');
    const m=document.createElement('div');m.className='modal-bg';
    m.innerHTML='<section class="modal"><header><b>'+esc(b.title)+'</b><button id="close">Cerrar ×</button></header><div class="notice">PDF ficticio de demostración; no contiene material privado.</div><iframe src="'+esc(url)+'" title="PDF de demostración"></iframe></section>';
    document.body.append(m);m.querySelector('#close').onclick=()=>m.remove();m.onclick=e=>{if(e.target===m)m.remove()};return;
  }
  if(b.provider!=='r2')return toast('Proveedor de documento no compatible');
  if(!c.pdfGatewayUrl)return toast('Falta configurar la dirección del gateway PDF');
  const isMobilePhone=Boolean(navigator.userAgentData?.mobile)||/Android.*Mobile|iPhone|iPod|Windows Phone|IEMobile/i.test(navigator.userAgent||'');
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)return login('Tu sesión expiró. Inicia sesión nuevamente.');
  if(!me?.id)return login('Debes iniciar sesión para leer documentos.');

  const gateway=c.pdfGatewayUrl.replace(/\/+$/,'')+'/pdf/'+encodeURIComponent(id);
  const downloadGateway=gateway+'?download=1';

  if(isMobilePhone){
    try{
      const ticketResponse=await fetch(c.pdfNativeGatewayUrl.replace(/\/+$/,'')+'/ticket/'+encodeURIComponent(id),{
        method:'POST',
        headers:{Authorization:'Bearer '+session.access_token}
      });
      const ticketBody=await ticketResponse.text();
      let ticketData={};
      try{ticketData=JSON.parse(ticketBody)}catch{}
      if(!ticketResponse.ok||!ticketData.url){
        const detail=(ticketData.error||ticketData.message||ticketBody||'Respuesta vacía del servidor').replace(/\s+/g,' ').slice(0,260);
        throw new Error('Autorización HTTP '+ticketResponse.status+(detail?': '+detail:''));
      }
      try{
        const {error:readError}=await db.from('reading_events').insert({document_id:id,user_id:me.id,event_type:'opened'});
        if(readError)console.warn('Could not record PDF open event:',readError);
      }catch(readError){console.warn('Could not record PDF open event:',readError)}
      const mobileModal=document.createElement('div');
      mobileModal.className='modal-bg pdfium-mobile-modal';
      mobileModal.innerHTML='<section class="modal pdfium-mobile-shell"><header><b>'+esc(b.title)+'</b><button id="close-mobile-pdf" type="button">Volver a la biblioteca</button></header><div id="mobile-pdf-viewer" class="pdfium-mobile-viewer"></div><p class="pdfium-mobile-status" id="mobile-pdf-status">Preparando visor PDFium… El documento se procesa en este dispositivo.</p></section>';
      document.body.append(mobileModal);
      const viewerHost=mobileModal.querySelector('#mobile-pdf-viewer');
      const status=mobileModal.querySelector('#mobile-pdf-status');
      let mobileViewer=null,closed=false;
      const closeMobilePdf=()=>{
        closed=true;
        try{mobileViewer?.remove()}catch{}
        mobileModal.remove();
      };
      mobileModal.querySelector('#close-mobile-pdf').onclick=closeMobilePdf;
      mobileModal.onclick=event=>{if(event.target===mobileModal)closeMobilePdf()};
      try{
        status.textContent='Cargando motor PDFium WebAssembly…';
        const {default:EmbedPDF}=await import('https://cdn.jsdelivr.net/npm/@embedpdf/viewer@3/dist/embedpdf.js');
        if(closed)return;
        mobileViewer=EmbedPDF.init({
          target:viewerHost,
          src:ticketData.url,
          theme:themeMode,
          locale:'es',
          size:'compact',
          touch:true,
          // Móvil: una página por gesto reduce el trabajo simultáneo de renderizado.
          plugins:{
            stage:{
              flow:'paged',
              spread:'none',
              zoom:{mode:'fit-width'}
            },
            render:{
              // BMP evita el coste de compresión en móviles con memoria suficiente.
              format:Number(navigator.deviceMemory||0)>=6?'bmp':'png',
              tiles:{prefetch:{margin:0.25,velocityBias:true}}
            }
          },
          fetch:(url,init)=>fetch(url,init),
          onReady:()=>{if(!closed)status.remove()}
        });
      }catch(viewerError){
        console.error('PDFium mobile viewer failed:',viewerError);
        if(!closed)status.textContent='No se pudo iniciar el visor PDFium. '+(viewerError?.message||'Revisá la conexión e intentá nuevamente.');
      }
      return;
    }catch(error){
      console.error('Native mobile PDF opening failed:',error);
      toast('No se pudo abrir el PDF original. '+(error?.message||'Verificá tu sesión e intentá nuevamente.'));
      return;
    }
  }
  const safeName=metadataTitleClean(b.title||'documento').replace(/[\\/:*?"<>|]+/g,'_').trim()||'documento';
  const filename=(safeName.toLowerCase().endsWith('.pdf')?safeName:safeName+'.pdf').slice(0,180);
  const nativeLimit=128*1024*1024;
  const nativeMode=!isMobilePhone&&(!b.sizeBytes||b.sizeBytes<=nativeLimit);
  const m=document.createElement('div');m.className='modal-bg';
  m.innerHTML='<section class="modal pdf-modal"><header><b>'+esc(b.title)+'</b><div class="pdf-tools"><a id="download-pdf" class="pdf-download" hidden>Descargar PDF</a><button id="close">Cerrar ×</button></div></header>'+(nativeMode?'<div class="pdf-native-wrap"><iframe id="pdf-frame" title="Documento PDF"></iframe></div>':'<div class="pdf-tools pdfium-desktop-tools" id="pdfium-desktop-tools"><button id="download-large" type="button">Descargar PDF</button><span>Visor PDFium · procesamiento local</span></div><div id="pdfium-desktop-viewer" class="pdfium-desktop-viewer"></div><div class="pdf-tools large-pdf-tools" id="pdfjs-tools" hidden><button id="prev" disabled>Anterior</button><span id="page-label">Cargando…</span><button id="next" disabled>Siguiente</button><button id="zoom-out">−</button><button id="zoom-in">+</button><button id="download-pdfjs" type="button">Descargar PDF</button></div><div class="pdf-scroll" id="pdfjs-scroll" hidden><canvas id="pdf-canvas"></canvas></div>')+'<p class="pdf-status" id="pdf-status">Verificando sesión y permisos…</p></section>';
  document.body.append(m);
  let pdf=null,loadingTask=null,renderTask=null,objectUrl=null,pdfiumViewer=null,modalClosed=false;
  const status=m.querySelector('#pdf-status'),download=m.querySelector('#download-pdf');
  const close=()=>{modalClosed=true;try{renderTask?.cancel()}catch{}try{loadingTask?.destroy()}catch{}try{pdfiumViewer?.remove()}catch{}if(objectUrl)URL.revokeObjectURL(objectUrl);m.remove()};
  m.querySelector('#close').onclick=close;m.onclick=e=>{if(e.target===m)close()};

  let readRecorded=false;
  const recordRead=async()=>{if(!live||readRecorded)return;const {error}=await db.from('reading_events').insert({document_id:id,user_id:me.id,event_type:'opened'});if(!error)readRecorded=true};
  const streamDownload=async()=>{
    if(!window.showSaveFilePicker){
      if(isMobilePhone&&(!b.sizeBytes||b.sizeBytes<=nativeLimit)){
        try{
          status.textContent='Preparando descarga…';
          const response=await fetch(downloadGateway,{headers:{Authorization:'Bearer '+session.access_token}});
          if(!response.ok)throw new Error((await response.text())||'No se pudo descargar el PDF.');
          const blob=await response.blob();
          const signature=new Uint8Array(await blob.slice(0,5).arrayBuffer());
          if(signature.length!==5||new TextDecoder().decode(signature)!=='%PDF-')throw new Error('El servidor no devolvió un PDF válido.');
          const url=URL.createObjectURL(new Blob([blob],{type:'application/pdf'}));
          const link=document.createElement('a');link.href=url;link.download=filename;link.style.display='none';document.body.append(link);link.click();link.remove();
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          status.textContent='Descarga iniciada.';
        }catch(error){
          console.error(error);status.textContent='No se pudo descargar el PDF. '+(error?.message||'');
        }
        return;
      }
      toast('Este navegador no permite guardar el PDF directamente. Abrí la biblioteca en un navegador compatible con guardado de archivos.');
      return;
    }
    try{
      const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'Documento PDF',accept:{'application/pdf':['.pdf']}}]});
      status.textContent='Descargando PDF…';
      const response=await fetch(downloadGateway,{headers:{Authorization:'Bearer '+session.access_token}});
      if(!response.ok)throw new Error((await response.text())||'No se pudo descargar el PDF.');
      if(!response.body)throw new Error('El navegador no permite recibir el archivo por streaming.');
      const writable=await handle.createWritable();
      await response.body.pipeTo(writable);
      status.textContent='Descarga completada.';
      toast('PDF descargado correctamente.');
    }catch(error){
      if(error?.name==='AbortError')return;
      console.error(error);status.textContent='No se pudo descargar el PDF. '+(error?.message||'');
    }
  };

  try{
    if(nativeMode){
      const response=await fetch(gateway,{headers:{Authorization:'Bearer '+session.access_token}});
      if(!response.ok)throw new Error((await response.text())||'No se pudo recuperar el PDF.');
      const blob=await response.blob();
      const signature=new Uint8Array(await blob.slice(0,5).arrayBuffer());
      if(signature.length!==5||new TextDecoder().decode(signature)!=='%PDF-')throw new Error('El servidor no devolvió un archivo PDF válido.');
      const pdfBlob=new Blob([blob],{type:'application/pdf'});
      objectUrl=URL.createObjectURL(pdfBlob);
      const frame=m.querySelector('#pdf-frame');
      frame.src=objectUrl;
      download.href=objectUrl;
      download.download=filename;
      download.title='Guardar como '+filename;
      download.setAttribute('aria-label','Descargar '+filename);
      download.textContent='Descargar PDF';
      download.hidden=false;
      status.textContent='PDF original abierto. Para conservar el nombre "'+filename+'", usá el botón Descargar PDF de esta ventana.';
      await recordRead();
    }else{
      const pdfjsTools=m.querySelector('#pdfjs-tools');
      const pdfjsScroll=m.querySelector('#pdfjs-scroll');
      const viewerHost=m.querySelector('#pdfium-desktop-viewer');
      const pdfiumTools=m.querySelector('#pdfium-desktop-tools');
      let pdfjsModule=null,pageNum=1,scale=1;

      const draw=async()=>{
        if(!pdf||modalClosed)return;
        if(renderTask){try{renderTask.cancel()}catch{}}
        const p=await pdf.getPage(pageNum),viewport=p.getViewport({scale}),dpr=window.devicePixelRatio||1;
        const canvas=m.querySelector('#pdf-canvas'),ctx=canvas.getContext('2d'),label=m.querySelector('#page-label');
        canvas.width=Math.floor(viewport.width*dpr);canvas.height=Math.floor(viewport.height*dpr);
        canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
        renderTask=p.render({canvasContext:ctx,viewport,transform:dpr!==1?[dpr,0,0,dpr,0,0]:null});
        try{await renderTask.promise}catch(e){if(e?.name!=='RenderingCancelledException')throw e}
        if(modalClosed||!pdf)return;
        label.textContent=pageNum+' / '+pdf.numPages;
        m.querySelector('#prev').disabled=pageNum<=1;
        m.querySelector('#next').disabled=pageNum>=pdf.numPages;
        status.textContent='PDF.js de respaldo · lectura por rangos';
      };

      const loadPdfJs=async()=>{
        if(modalClosed)return;
        pdfiumTools.hidden=true;
        viewerHost.hidden=true;
        pdfjsTools.hidden=false;
        pdfjsScroll.hidden=false;
        status.textContent='No se pudo iniciar PDFium. Cargando visor de respaldo por rangos…';
        pdfjsModule=pdfjsModule||await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');
        if(modalClosed)return;
        pdfjsModule.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
        loadingTask=pdfjsModule.getDocument({url:gateway,httpHeaders:{Authorization:'Bearer '+session.access_token},withCredentials:false,disableAutoFetch:false,disableStream:false,rangeChunkSize:65536});
        pdf=await loadingTask.promise;
        if(modalClosed)return;
        await recordRead();
        await draw();
      };

      m.querySelector('#prev').onclick=()=>{if(pageNum>1){pageNum--;draw().catch(e=>status.textContent=e.message)}};
      m.querySelector('#next').onclick=()=>{if(pdf&&pageNum<pdf.numPages){pageNum++;draw().catch(e=>status.textContent=e.message)}};
      m.querySelector('#zoom-in').onclick=()=>{scale=Math.min(3,scale+.2);draw().catch(e=>status.textContent=e.message)};
      m.querySelector('#zoom-out').onclick=()=>{scale=Math.max(.5,scale-.2);draw().catch(e=>status.textContent=e.message)};
      m.querySelector('#download-large').onclick=streamDownload;
      m.querySelector('#download-pdfjs').onclick=streamDownload;

      try{
        if(!c.pdfNativeGatewayUrl)throw new Error('No está configurado el servicio de tickets PDF.');
        status.textContent='Solicitando acceso seguro para PDFium…';
        const ticketUrl=String(c.pdfNativeGatewayUrl||'')+'/ticket/'+encodeURIComponent(id);
        const ticketResponse=await fetch(ticketUrl,{
          method:'POST',
          headers:{Authorization:'Bearer '+session.access_token}
        });
        const ticketBody=await ticketResponse.text();
        let ticketData={};try{ticketData=JSON.parse(ticketBody)}catch{}
        if(!ticketResponse.ok||!ticketData.url){
          const detail=(ticketData.error||ticketData.message||ticketBody||'Respuesta vacía del servidor').replace(/\s+/g,' ').slice(0,240);
          throw new Error('Autorización HTTP '+ticketResponse.status+(detail?': '+detail:''));
        }
        status.textContent='Cargando motor PDFium WebAssembly…';
        const {default:EmbedPDF}=await import('https://cdn.jsdelivr.net/npm/@embedpdf/viewer@3/dist/embedpdf.js');
        if(modalClosed)return;
        await recordRead();
        pdfiumViewer=EmbedPDF.init({
          target:viewerHost,
          src:ticketData.url,
          theme:themeMode,
          locale:'es',
          size:'expanded',
          touch:false,
          plugins:{
            stage:{flow:'paged',spread:'none',zoom:{mode:'fit-width'}},
            render:{
              format:Number(navigator.deviceMemory||0)>=6?'bmp':'png',
              tiles:{prefetch:{margin:0.5,velocityBias:true}}
            }
          },
          fetch:(url,init)=>fetch(url,init),
          onReady:()=>{if(!modalClosed)status.textContent='PDFium listo · documento original procesado localmente.'}
        });
      }catch(viewerError){
        console.error('Desktop PDFium default viewer failed:',viewerError);
        if(modalClosed)return;
        try{pdfiumViewer?.remove()}catch{}
        pdfiumViewer=null;
        viewerHost.replaceChildren();
        await loadPdfJs();
        status.textContent='PDFium no pudo iniciarse; se activó PDF.js como respaldo. '+(viewerError?.message||'');
      }
    }
  }catch(e){
    console.error(e);status.textContent='No se pudo abrir el documento. '+(e?.message||'Verifica tu sesión y permisos.');
    if(e?.status===401||e?.status===403)setTimeout(()=>{if(document.body.contains(m))login('Tu sesión expiró o no tienes permiso para este documento.')},900);
  }
}

async function adminUsersAction(body){const {data,error}=await db.functions.invoke('admin-users',{body});if(error)throw new Error(error.message||'Error de administración');if(data?.error)throw new Error(data.error);return data}
function roleCheckboxes(selected=['student']){
 const chosen=new Set(selected||[]);
 return '<fieldset class="role-assignment-fieldset"><legend>Roles y permisos</legend><div class="role-checkbox-grid">'+
  '<label><input type="checkbox" name="roles" value="student" '+(chosen.has('student')?'checked':'')+'> <span><b>Estudiante</b><small>Biblioteca y beneficios.</small></span></label>'+
  '<label><input type="checkbox" name="roles" value="teacher" '+(chosen.has('teacher')?'checked':'')+'> <span><b>Docente</b><small>Gestiona las materias asignadas por administración.</small></span></label>'+
  '<label><input type="checkbox" name="roles" value="editor" '+(chosen.has('editor')?'checked':'')+'> <span><b>Editor</b><small>Fichas bibliográficas, colecciones y metadatos.</small></span></label>'+
  '<label><input type="checkbox" name="roles" value="institutional_librarian" '+(chosen.has('institutional_librarian')?'checked':'')+'> <span><b>Bibliotecario/a institucional</b><small>Catálogo físico y solicitudes de digitalización.</small></span></label>'+
  '<label><input type="checkbox" name="roles" value="admin" '+(chosen.has('admin')?'checked':'')+'> <span><b>Administrador</b><small>Gestión integral del sistema.</small></span></label>'+
 '</div><small>Los roles son acumulables: podés asignar, por ejemplo, Estudiante + Editor o Docente + Editor.</small></fieldset>';
}
function addUser(){
 const m=document.createElement('div');m.className='modal-bg';
 m.innerHTML='<section class="modal user-modal"><header><b>Crear usuario</b><button id="close" type="button">Cerrar</button></header><form id="new"><label>Nombre visible<input name="fullName" required maxlength="120"></label><label>Username opcional<input name="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]{3,32}"></label><label>Correo electrónico<input name="email" type="email" required></label><label>Contraseña temporal<input name="password" type="password" minlength="8" required></label>'+roleCheckboxes(['student'])+'<label>Estado inicial<select name="status"><option value="active" selected>Activo</option><option value="paused">Pausado</option><option value="suspended">Suspendido</option></select></label><label>Mensaje para el usuario<textarea name="accessMessage" rows="3" maxlength="1000" placeholder="Mensaje que verá al intentar ingresar con sus credenciales"></textarea><small>Se muestra después de validar la contraseña. Una cuenta pausada o suspendida no podrá iniciar sesión.</small></label><button class="primary">Crear usuario</button></form></section>';
 document.body.append(m);m.querySelector('#close').onclick=()=>m.remove();
 m.querySelector('#new').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.currentTarget),body=Object.fromEntries(fd);body.roles=fd.getAll('roles');
  if(!body.roles.length)return toast('Seleccioná al menos un rol.');
  try{await adminUsersAction({action:'create',...body});toast('Usuario creado.');m.remove();await loadUser(me)}
  catch(error){toast('No se pudo crear: '+error.message)}
 };
}
function editUser(id){
 const u=users.find(x=>x.id===id);if(!u)return;
 const selected=u.roles||[u.role||'student'];
 const m=document.createElement('div');m.className='modal-bg';
 m.innerHTML='<section class="modal user-modal"><header><b>Editar usuario</b><button id="close" type="button">Cerrar</button></header><form id="edit"><label>Nombre visible<input name="fullName" maxlength="120" value="'+esc(u.name)+'" required></label><label>Username<input name="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]{3,32}" value="'+esc(u.username||'')+'"></label>'+roleCheckboxes(selected)+'<label>Estado<select name="status"><option value="active" '+(u.status==='active'?'selected':'')+'>Activo</option><option value="paused" '+(u.status==='paused'?'selected':'')+'>Pausado</option><option value="suspended" '+(u.status==='suspended'?'selected':'')+'>Suspendido</option></select></label><label>Mensaje para el usuario<textarea name="accessMessage" rows="3" maxlength="1000" placeholder="Mensaje visible cuando intente ingresar">'+esc(u.access_message||'')+'</textarea><small>Al pausar o suspender se revocan las sesiones activas.</small></label><p class="muted">Correo: '+esc(u.email)+' · el usuario puede cambiarlo desde Mi cuenta.</p><button class="primary">Guardar cambios</button></form></section>';
 document.body.append(m);m.querySelector('#close').onclick=()=>m.remove();
 m.querySelector('#edit').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.currentTarget),body=Object.fromEntries(fd);body.roles=fd.getAll('roles');
  if(!body.roles.length)return toast('Seleccioná al menos un rol.');
  try{await adminUsersAction({action:'update',userId:id,...body});toast('Usuario actualizado.');m.remove();await loadUser(me)}
  catch(error){toast('No se pudo actualizar: '+error.message)}
 };
}
async function manageTeacherSubjects(userId){
  const teacher=users.find(x=>x.id===userId);
  if(!hasRole('admin')||!live||!teacher||!(teacher.roles||[teacher.role]).includes('teacher'))return;
  const [subjectsResult,assignmentsResult]=await Promise.all([
   db.from('curriculum_subjects').select('id,name,year,subject_number,position,subject_type').order('year').order('position'),
   db.from('teacher_subject_assignments').select('subject_id').eq('teacher_id',userId)
  ]);
  if(subjectsResult.error)return toast('No se pudieron cargar las materias: '+subjectsResult.error.message);
  if(assignmentsResult.error)return toast('No se pudieron cargar las asignaciones: '+assignmentsResult.error.message);
  const subjects=subjectsResult.data||[],current=new Set((assignmentsResult.data||[]).map(x=>x.subject_id));
  const rows=subjects.map(subject=>{
   const itemLabel=subject.subject_type==='institutional'?'EDI · '+subject.name:((subject.year?subject.year+'.º año · ':'')+subject.name);
   return '<label class="teacher-subject-option"><input type="checkbox" data-teacher-subject="'+esc(subject.id)+'" '+(current.has(subject.id)?'checked':'')+'><span>'+esc(itemLabel)+'</span></label>';
  }).join('');
  const m=document.createElement('div');m.className='modal-bg';
  m.innerHTML='<section class="modal user-modal teacher-assignment-modal"><header><div><b>Materias asignadas</b><small>'+esc(teacher.name||teacher.email)+' · Docente</small></div><button id="close" type="button">Cerrar</button></header><p class="muted">Seleccioná las unidades curriculares que este docente podrá administrar en la sección Profesorado.</p><div class="teacher-subject-options">'+(rows||'<p class="muted">No hay materias cargadas.</p>')+'</div><footer class="teacher-assignment-actions"><button type="button" class="secondary" id="cancel">Cancelar</button><button type="button" class="primary" id="save" '+(!subjects.length?'disabled':'')+'>Guardar asignaciones</button></footer></section>';
  document.body.append(m);
  const close=()=>m.remove();m.querySelector('#close').onclick=close;m.querySelector('#cancel').onclick=close;
  m.querySelector('#save').onclick=async()=>{
   const button=m.querySelector('#save'),selected=new Set([...m.querySelectorAll('[data-teacher-subject]:checked')].map(x=>x.dataset.teacherSubject));
   const additions=[...selected].filter(id=>!current.has(id)),removals=[...current].filter(id=>!selected.has(id));
   if(!additions.length&&!removals.length)return close();
   button.disabled=true;button.textContent='Guardando…';
   try{
    if(additions.length){
     const result=await db.from('teacher_subject_assignments').insert(additions.map(subject_id=>({teacher_id:userId,subject_id,assigned_by:me.id})));
     if(result.error)throw result.error;
    }
    if(removals.length){
     const result=await db.from('teacher_subject_assignments').delete().eq('teacher_id',userId).in('subject_id',removals);
     if(result.error)throw result.error;
    }
    close();toast('Asignaciones docentes actualizadas.');await loadUser(me);
   }catch(error){
    button.disabled=false;button.textContent='Guardar asignaciones';
    toast('No se pudieron guardar todas las asignaciones: '+(error.message||'error inesperado'));
   }
  };
 }
 async function deleteUser(id){const u=users.find(x=>x.id===id);if(!u||id===me.id)return;if(!confirm('¿Eliminar la cuenta de '+(u.name||u.email)+'? Esta acción no se puede deshacer.'))return;try{await adminUsersAction({action:'delete',userId:id});toast('Usuario eliminado.');await loadUser(me)}catch(error){toast('No se pudo eliminar: '+error.message)}}

async function deleteSelectedDocuments(ids){
  if(!hasRole('admin')||metadataInProgress)return;
  const unique=[...new Set(ids)].filter(Boolean),all=[...books,...pendingDocs],targets=unique.map(id=>all.find(x=>x.id===id)).filter(Boolean);
  if(!targets.length)return toast('No hay documentos seleccionados.');
  const preview=targets.slice(0,4).map(x=>x.title).join(' · '),extra=targets.length>4?' y '+(targets.length-4)+' más':'';
  if(!confirm('Vas a eliminar definitivamente '+targets.length+' documento(s) y sus archivos PDF privados.\n\n'+preview+extra+'\n\nEsta acción no se puede deshacer. ¿Continuar?'))return;
  const{data:{session}}=await db.auth.getSession();
  if(!session?.access_token)return login('Tu sesión expiró. Inicia sesión nuevamente.');
  const button=document.querySelector('#delete-selected-books');if(button)button.disabled=true;
  const base=(c.pdfGatewayUrl||'').replace(/\/+$/,''),token=session.access_token;
  let cursor=0,deleted=0,failed=[],cleanupPending=[];
  const worker=async()=>{
    while(true){
      const index=cursor++;if(index>=targets.length)return;
      const doc=targets[index];
      try{
        const response=await fetch(base+'/document/'+encodeURIComponent(doc.id),{method:'DELETE',headers:{Authorization:'Bearer '+token}});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error||'No se pudo eliminar');
        selectedBookIds.delete(doc.id);deleted++;
        if(result.storageCleanupPending)cleanupPending.push(doc.title);
      }catch(error){failed.push(doc.title+' ('+(error?.message||'error')+')')}
      if(button)button.textContent='Eliminando '+deleted+'/'+targets.length+'…';
    }
  };
  await Promise.all(Array.from({length:Math.min(3,targets.length)},worker));
  if(button)button.textContent='Eliminar seleccionados';
  await loadUser(me);
  const details=[...failed.map(x=>'No eliminado: '+x),...cleanupPending.map(x=>'Registro eliminado; limpiar objeto R2: '+x)];
  toast('Eliminación terminada: '+deleted+'/'+targets.length+' documento(s).'+(details.length?' '+details.join('; ').slice(0,500):''));
}

async function deleteDocument(id){const d=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);if(!d||!hasRole('admin'))return;if(!confirm('¿Eliminar definitivamente "'+d.title+'" y su PDF privado? Esta acción no se puede deshacer.'))return;const {data:{session}}=await db.auth.getSession();if(!session?.access_token)return login('Tu sesión expiró.');const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');try{const response=await fetch(base+'/document/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+session.access_token}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'No se pudo eliminar.');selectedBookIds.delete(id);toast(result.storageCleanupPending?'Registro eliminado; el almacenamiento requiere limpieza manual.':'Documento y archivo eliminados.');await loadUser(me)}catch(error){toast('Error al eliminar: '+error.message)}}
function metadataTextKey(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function metadataTitleClean(value){
 return String(value||'').replace(/\s+/g,' ').trim()
  .replace(/\s*(?:p[aá]g(?:ina)?\.?\s*\d+|page\s+\d+)\s*$/i,'')
  .replace(/\s*\|\s*(?:BA|MEL)\s*[-.]?\s*\d{3,8}\s*$/i,'')
  .trim();
}
function metadataTitleUsable(value){
  const title=metadataTitleClean(value),key=metadataTextKey(title);
  if(title.length<4||title.length>180||title.includes('�')||(/�/g.test(title)&&((title.match(/�/g)||[]).length>1)))return false;
  if(/copyright|derechos reservados|isbn|issn|catalogaci[oó]n|catalogacion|c[oó]digo de catalogaci[oó]n|copyright|impreso en|printed in|buenos aires.{0,30}argentina/i.test(title))return false;
  if(/^(?:versi[oó]n comisionada por sadaic|vol(?:ume)?\.?\s*\d|n[úu]mero\s*\d|contents|[íi]ndice|contenido|bibliograf[ií]a|editorial|ediciones|published by|www\.|https?:)/i.test(title))return false;
  if(/^(?:\d+\s*)?ba\s*[-.]?\s*\d{3,}$/i.test(title)||/^d\s+y\s+k\s+i\s+n\s+s\s+o\s+n/i.test(title))return false;
  if(/^c[oó]digo de catalogaci[oó]n/i.test(title)||/^versi[oó]n comisionada/i.test(title))return false;
  if(key.split(' ').filter(Boolean).length<1)return false;
  return true;
}
function metadataNameLike(value){
  const s=String(value||'').replace(/[©®].*$/,'').trim(),words=s.split(/\s+/).filter(Boolean);
  if(words.length<2||words.length>5||/copyright|buenos aires|argentina|editorial|ricordi|musicales|sadaic|isbn/i.test(s))return false;
  const connectors=new Set(['de','del','la','las','los','y','e','da','do','van','von','the','of']);
  const cleanWords=words.map(w=>w.replace(/,$/,''));
  const valid=cleanWords.filter(w=>!connectors.has(w.toLowerCase())).every(w=>/^(?:[A-ZÁÉÍÓÚÜÑ]\.?|[A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ.'’\-]+)$/.test(w));
  return valid&&cleanWords.filter(w=>!connectors.has(w.toLowerCase())).length>=2;
}
function metadataAuthorClean(value){
  let s=String(value||'').replace(/(?:©|copyright|derechos reservados).*/i,'').replace(/\s+/g,' ').trim();
  s=s.replace(/^(?:autor(?:es)?|por|escrito por|written by|by|compositor(?:es)?|composer|composed by|m[uú]sica de|letra y m[uú]sica|arr(?:eglo)?(?: de| by)?)\s*[:\-]?\s*/i,'').trim();
  return s;
}
function metadataAuthorUsable(value){
  const s=metadataAuthorClean(value);
  return !!s&&s.length<=120&&!/[�]/.test(s)&&!/[.!?].{20,}/.test(s)&&metadataNameLike(s);
}
function metadataValidIsbn(value){
  const v=String(value||'').replace(/[^0-9Xx]/g,'').toUpperCase();
  if(v.length===13&&/^(?:978\d{10}|979[1-9]\d{9})$/.test(v)){
    let sum=0;for(let i=0;i<12;i++)sum+=Number(v[i])*(i%2?3:1);
    return (10-sum%10)%10===Number(v[12])?v:null;
  }
  if(v.length===10&&/^\d{9}[\dX]$/.test(v)){
    let sum=0;for(let i=0;i<9;i++)sum+=Number(v[i])*(10-i);
    sum+=v[9]==='X'?10:Number(v[9]);
    return sum%11===0?v:null;
  }
  return null;
}
function metadataValidIsmn(value){
  const raw=String(value||'').trim().toUpperCase();
  const compact=raw.replace(/[^0-9]/g,'');
  if(/^9790\d{9}$/.test(compact)){
    let sum=0;for(let i=0;i<12;i++)sum+=Number(compact[i])*(i%2?3:1);
    return (10-sum%10)%10===Number(compact[12])?compact:null;
  }
  if(/^M[- ]?\d{4}[- ]?\d{4}[- ]?[0-9X]$/.test(raw)){
    return 'M-'+raw.replace(/^M[- ]?/,'').replace(/[- ]/g,'').replace(/^(.{4})(.{4})(.)$/,'$1-$2-$3');
  }
  return null;
}
function metadataValidIssn(value){
  const v=String(value||'').replace(/[^0-9Xx]/g,'').toUpperCase();
  if(!/^\d{7}[\dX]$/.test(v))return null;
  let sum=0;for(let i=0;i<7;i++)sum+=Number(v[i])*(8-i);
  const check=(11-sum%11)%11,expected=check===10?'X':String(check);
  return expected===v[7]?v.slice(0,4)+'-'+v.slice(4):null;
}
function metadataNormalizeDoi(value){
  return String(value||'').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').replace(/^doi\s*:\s*/i,'').replace(/[.,;:!?)\]}]+$/g,'').toLowerCase();
}
function metadataNormalizeIdentifier(type,value){
  const raw=String(value||'').trim();
  if(type==='isbn')return metadataValidIsbn(raw)||raw.replace(/[^0-9Xx]/g,'').toUpperCase();
  if(type==='ismn')return metadataValidIsmn(raw)||raw.replace(/[^0-9A-Z]/g,'').toUpperCase();
  if(type==='issn')return metadataValidIssn(raw)||raw.replace(/[^0-9Xx]/g,'').toUpperCase();
  if(type==='doi')return metadataNormalizeDoi(raw);
  if(type==='publisher_number'){const upper=raw.toUpperCase(),compact=upper.replace(/[^A-Z0-9]/g,'');if(/^(?:BA|MEL|ERA)\d+$/.test(compact))return compact.replace(/^(BA|ERA)0+([0-9]+)$/,'$1$2');return upper.replace(/\s+/g,' ').replace(/\s*([-./])\s*/g,'$1').trim();}
  if(type==='iswc')return raw.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(type==='oclc')return raw.replace(/[^0-9]/g,'');
  return raw;
}
function metadataIdentifierLabel(type){
  return({isbn:'ISBN',issn:'ISSN',doi:'DOI',ismn:'ISMN',iswc:'ISWC',isrc:'ISRC',oclc:'OCLC',publisher_number:'Número editorial / de plancha'})[type]||String(type||'Identificador');
}
function metadataUniqueIdentifiers(items){
  const map=new Map();
  for(const item of items||[]){
    if(!item?.type||!item?.value)continue;
    const type=String(item.type),value=String(item.value).trim(),normalized=item.normalized||metadataNormalizeIdentifier(type,value);
    if(!normalized)continue;
    const key=type+':'+normalized,old=map.get(key);
    if(old){
      old.pages=[...new Set([...(old.pages||[]),...(item.pages||[])])].sort((a,b)=>a-b);
      old.occurrences=Math.max(old.occurrences||0,item.occurrences||0);
      if(item.sourceRecord&&!old.sourceRecord)old.sourceRecord=item.sourceRecord;
      if(item.confidence)old.confidence=Math.max(old.confidence||0,item.confidence);
    }else map.set(key,{type,value,normalized,source:item.source||'pdf_text',pages:[...(item.pages||[])],occurrences:item.occurrences||0,confidence:item.confidence||null});
  }
  return [...map.values()];
}
function metadataExtractPublisherNumbers(pageLines){
  const found=new Map();
  const patterns=[
    /\b(?:BA\s*[-.]?\s*\d{4,7}(?:[-.]\d{2,3})?|MEL\s*[-.]?\s*\d{3,8}|ERA\s*[-.]?\s*\d{3,8})\b/gi,
    /\b(?:Bestell[- ]?(?:Nr\.?|Nummer)|Verlags[- ]?(?:Nr\.?|Nummer)|Publisher(?:'s)?\s*(?:No\.?|Number)|Plate\s*(?:No\.?|Number)|Plattennummer|Número\s+de\s+plancha|Cat(?:alogue|alog)?\s*(?:No\.?|Number))\s*[:#-]?\s*([A-Z]{1,5}\s*[-.]?\s*\d{3,8}(?:[-.]\d{2,3})?)/gi
  ];
  for(const line of pageLines||[]){
    for(let pi=0;pi<patterns.length;pi++){
      const re=new RegExp(patterns[pi].source,patterns[pi].flags);let m;
      while((m=re.exec(line.text||''))){
        const raw=(pi===0?m[0]:m[1]).replace(/\s+/g,' ').trim().toUpperCase();
        const normalized=metadataNormalizeIdentifier('publisher_number',raw),key=normalized;
        if(!found.has(key))found.set(key,{type:'publisher_number',value:raw,normalized,pages:new Set(),occurrences:0,source:'pdf_text',confidence:0});
        const record=found.get(key);record.pages.add(line.page);record.occurrences++;
        if(pi===0)record.confidence=Math.max(record.confidence,72);
        if(pi===1)record.confidence=Math.max(record.confidence,80);
      }
    }
  }
  return [...found.values()].filter(x=>x.pages.size>=2||x.confidence>=72).map(x=>({
    type:x.type,value:x.value,normalized:x.normalized,source:x.source,pages:[...x.pages].sort((a,b)=>a-b),
    occurrences:x.occurrences,confidence:x.pages.size>=3?96:x.pages.size>=2?88:x.confidence
  }));
}
function metadataExtractIdentifiers(text,pageLines=[]){
  const source=String(text||''),found=[];
  const add=(type,value)=>{
    const normalized=metadataNormalizeIdentifier(type,value);if(!normalized)return;
    const needle=String(value).replace(/[^0-9A-Za-z]/g,'').toUpperCase();
    const pages=[...new Set((pageLines||[]).filter(line=>String(line.text||'').replace(/[^0-9A-Za-z]/g,'').toUpperCase().includes(needle)).map(line=>line.page))];
    found.push({type,value:String(value).trim(),normalized,source:'pdf_text',pages,occurrences:pages.length,confidence:pages.length>=2?92:75});
  };
  let m;
  const issnRe=/\bISSN(?:-L)?\s*[:#]?\s*([0-9Xx][0-9Xx\s-]{7,14})/ig;
  while((m=issnRe.exec(source))){const v=metadataValidIssn(m[1]);if(v)add('issn',v)}
  const doiRe=/(?:\bdoi\s*:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/[0-9A-Z._;()/:+-]+)/ig;
  while((m=doiRe.exec(source))){const v=metadataNormalizeDoi(m[1]);if(v)add('doi',v)}
  const ismnLabeled=/\bISMN\s*[:#-]?\s*(M[- ]?\d{4}[- ]?\d{4}[- ]?[0-9Xx]|979[- ]?0(?:[- ]?\d){9})/ig;
  while((m=ismnLabeled.exec(source))){const v=metadataValidIsmn(m[1]);if(v)add('ismn',v)}
  for(const raw of source.match(/\b979[ -]?0(?:[ -]?\d){9}\b/g)||[]){const v=metadataValidIsmn(raw);if(v)add('ismn',v)}
  const iswcRe=/\bISWC\s*[:#-]?\s*(T[- ]?\d{3}[. -]?\d{3}[. -]?\d{3}[-. ]?\d)\b/ig;
  while((m=iswcRe.exec(source)))add('iswc',m[1]);
  const oclcRe=/\bOCLC(?:\s*(?:No\.?|number))?\s*[:#]?\s*(\d{5,12})\b/ig;
  while((m=oclcRe.exec(source)))add('oclc',m[1]);
  const isbnRe=/\b(?:e[-\s]?ISBN|ISBN(?:[-\s]?1[03])?)(?:\s*\([^)]{0,40}\)|\s+(?:(?:for|de|del)\s+)?(?:e-?book|e-?pub|ebook|digital|pdf|print|paperback|hardcover|electr[oó]nico))?\s*[:#-]?\s*([0-9Xx][0-9Xx\s-]{8,24})/ig;
  while((m=isbnRe.exec(source))){const v=metadataValidIsbn(m[1]);if(v)add('isbn',v)}
  const eanRe=/\b(?:EAN(?:-13)?|GTIN(?:-13)?)\s*[:#-]?\s*(97[89](?:[\s-]?\d){10})\b/ig;
  while((m=eanRe.exec(source))){const v=metadataValidIsbn(m[1]);if(v)add('isbn',v)}
  for(const item of source.match(/\b(?:97[89](?:[\s-]?\d){10}|(?:\d[\s-]?){9}[\dXx])\b/g)||[]){const v=metadataValidIsbn(item);if(v)add('isbn',v)}
  return metadataUniqueIdentifiers([...found,...metadataExtractPublisherNumbers(pageLines)]);
}
function metadataExtractRepeatedLines(pageLines){
  const map=new Map();
  for(const line of pageLines||[]){
    const value=String(line.text||'').replace(/\s+/g,' ').trim(),key=metadataTextKey(value);
    if(value.length<8||value.length>180||!key||/^\d+$/.test(key))continue;
    if(!map.has(key))map.set(key,{text:value,pages:new Set()});
    map.get(key).pages.add(line.page);
  }
  return [...map.values()].filter(x=>x.pages.size>=2)
    .sort((a,b)=>b.pages.size-a.pages.size||b.text.length-a.text.length)
    .slice(0,16).map(x=>({text:x.text,pages:[...x.pages].sort((a,b)=>a-b),pageCount:x.pages.size}));
}
function metadataSamplePages(total){
  const count=Math.max(0,Number(total)||0);if(!count)return[];
  const sampleCount=Math.min(18,count),pages=new Set();
  if(sampleCount===1)return[1];
  for(let i=0;i<sampleCount;i++)pages.add(Math.min(count,Math.max(1,Math.round(1+i*(count-1)/(sampleCount-1)))));
  return [...pages].sort((a,b)=>a-b);
}
function metadataParseIdentifierInput(value){
  const output=[];
  for(const line of String(value||'').split(/[\n;]+/).map(x=>x.trim()).filter(Boolean)){
    let type='',raw='';
    const labelled=line.match(/^([^:=]+)\s*[:=]\s*(.+)$/);
    if(labelled){const label=metadataTextKey(labelled[1]);raw=labelled[2].trim();
      if(label==='isbn'||label==='isbn 10'||label==='isbn 13')type='isbn';
      else if(label.startsWith('issn'))type='issn';
      else if(label==='doi')type='doi';
      else if(label==='ismn')type='ismn';
      else if(label==='iswc')type='iswc';
      else if(label==='oclc')type='oclc';
      else type='publisher_number';
    }else if(/^(?:BA\s*[-.]?\s*\d{4,7}|MEL\s*[-.]?\s*\d{3,8}|ERA\s*[-.]?\s*\d{3,8})/i.test(line)){type='publisher_number';raw=line}
    else continue;
    const normalized=metadataNormalizeIdentifier(type,raw);
    if(normalized&&raw)output.push({type,value:raw,normalized,source:'manual',pages:[],occurrences:0,confidence:100});
  }
  return metadataUniqueIdentifiers(output);
}
function metadataFormatIdentifiers(items){
  return (items||[]).map(x=>metadataIdentifierLabel(x.type)+': '+String(x.value||'')).join('\n');
}
function metadataExtractIsbn(text){
  return metadataExtractIdentifiers(text,[]).find(x=>x.type==='isbn')?.value||null;
}
function metadataExtractYear(text){const m=String(text||'').match(/(?:edici[oó]n(?:\s+(?:de|del|año))?|publicad[oa]|publicaci[oó]n|impres[oa]|printed|published|primera edici[oó]n)\D{0,35}((?:18|19|20)\d{2})/i);return m?Number(m[1]):null}
function metadataPageLines(items,pageNumber){
  const entries=(items||[]).filter(x=>String(x.str||'').trim()).map(x=>{
    const tr=x.transform||[],font=Math.max(1,Number(x.height)||Math.hypot(Number(tr[2])||0,Number(tr[3])||0)||1);
    return {text:String(x.str||'').trim(),x:Number(tr[4])||0,y:Number(tr[5])||0,font};
  }).sort((a,b)=>b.y-a.y||a.x-b.x);
  const groups=[];
  for(const entry of entries){
    let group=groups.find(g=>Math.abs(g.y-entry.y)<=Math.max(2,Math.min(4,entry.font*.22)));
    if(!group){group={y:entry.y,items:[]};groups.push(group)}
    group.items.push(entry);
  }
  return groups.map(g=>{
    const parts=g.items.sort((a,b)=>a.x-b.x),text=parts.map(x=>x.text).join(' ').replace(/\s+/g,' ').trim();
    return {text,page:pageNumber,y:g.y,font:Math.max(...parts.map(x=>x.font))};
  }).filter(x=>x.text.length>1);
}
function metadataTitleIsSpecific(value){
  const words=metadataTextKey(value).split(' ').filter(x=>x.length>1);
  return words.length>=2&&words.some(x=>x.length>=3);
}
function metadataTitleSimilarity(a,b){
 const stop=new Set(['a','an','and','the','of','in','on','for','with','to','from','by','de','del','la','el','los','las','y','e','en','por','para','un','una','unos','unas','al','do','da','das','dos','le','les','des','du','et','der','die','das','und','von','zu','im','am','book','libro','livro','volume','volumen','vol']);
 const aliases={
  teoria:'theory',teorico:'theory',teorica:'theory',music:'music',musica:'music',
  aula:'classroom',classroom:'classroom',armonia:'harmony',harmonia:'harmony',
  cancion:'song',canciones:'song',songs:'song',song:'song',
  infantil:'children',infantiles:'children',children:'children',
  ensenanza:'teaching',ensenanzas:'teaching',teaching:'teaching',
  aprendizaje:'learning',learning:'learning',metodo:'method',method:'method'
 };
 const variants=value=>String(value||'').split(/\s*[\/|;]\s*/).map(part=>{
  const tokens=metadataTextKey(part).split(' ').filter(token=>token.length>1&&!stop.has(token));
  return [...new Set(tokens.map(token=>aliases[token]||token))];
 }).filter(tokens=>tokens.length);
 const near=(left,right)=>{
  if(left===right)return true;
  if(Math.abs(left.length-right.length)>1||Math.min(left.length,right.length)<6)return false;
  let i=0,j=0,diff=0;
  while(i<left.length&&j<right.length){
   if(left[i]===right[j]){i++;j++;continue}
   diff++;if(diff>1)return false;
   if(left.length>right.length)i++;else if(right.length>left.length)j++;else{i++;j++}
  }
  if(i<left.length||j<right.length)diff++;
  return diff<=1;
 };
 const score=(left,right)=>{
  if(!left.length||!right.length)return 0;
  const unmatched=[...right],common=left.filter(token=>{
   const index=unmatched.findIndex(candidate=>near(token,candidate));
   if(index<0)return false;
   unmatched.splice(index,1);return true;
  }).length;
  return common/Math.max(left.length,right.length);
 };
 const left=variants(a),right=variants(b);
 if(!left.length||!right.length)return 0;
 let best=0;
 for(const l of left)for(const r of right)best=Math.max(best,score(l,r));
 return best;
}
let openLibraryRequestChain=Promise.resolve(),openLibraryLastRequest=0;
async function openLibraryFetch(url){
  const request=openLibraryRequestChain.then(async()=>{
    const wait=Math.max(0,1000-(Date.now()-openLibraryLastRequest));
    if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
    openLibraryLastRequest=Date.now();
    return fetch(url,{signal:AbortSignal.timeout(9000)});
  });
  openLibraryRequestChain=request.catch(()=>null);
  return request;
}

function metadataParseFilename(filename){
 const raw=metadataTitleClean(String(filename||'').split(/[\\/]/).pop()||'').replace(/\.pdf$/i,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
 let title=raw,authors=[];
 const by=raw.match(/^(.+?)\s+(?:por|by)\s+(.+)$/i);
 if(by&&metadataTitleUsable(by[1])){
  if(metadataNameLike(by[2]))authors=[metadataAuthorClean(by[2])];
  return{raw,title:metadataTitleClean(by[1]),authors:authors.filter(metadataAuthorUsable)};
 }
 // Common library filename convention: "Title (Author)".
 const suffix=raw.match(/^(.*?)\s+\(([^()]{2,100})\)$/);
 const suffixKey=suffix?metadataTextKey(suffix[2]):'';
 const nonAuthorSuffix=/^(?:spanish|english|french|german|italian|portuguese|russian|japanese|chinese|digital|print|ebook|e book|pdf|scan|scanned|nodrm|no drm|second edition|third edition|first edition|revised edition|special edition|student edition|international edition|spanish edition|english edition|french edition|german edition|italian edition|portuguese edition|digital edition|ebook edition)$/;
 if(suffix&&!nonAuthorSuffix.test(suffixKey)&&metadataNameLike(suffix[2])&&metadataAuthorUsable(suffix[2])){
  title=metadataTitleClean(suffix[1]);
  authors=[metadataAuthorClean(suffix[2])];
  if(metadataTitleUsable(title))return{raw,title,authors};
 }
 const parts=raw.split(/\s+(?:[-–—|])\s+/).map(metadataTitleClean).filter(Boolean);
 if(parts.length===2){
  const leftIsName=metadataNameLike(parts[0]),rightIsName=metadataNameLike(parts[1]);
  if(rightIsName&&!leftIsName)return{raw,title:parts[0],authors:[metadataAuthorClean(parts[1])].filter(metadataAuthorUsable)};
  if(leftIsName&&!rightIsName)return{raw,title:parts[1],authors:[metadataAuthorClean(parts[0])].filter(metadataAuthorUsable)};
 }
 return{raw,title:metadataTitleUsable(title)?title:raw,authors:[]};
}
function metadataAuthorsMatch(expected,found){
 if(!expected?.length||!found?.length)return false;
 const norm=values=>values.map(x=>metadataTextKey(x)).filter(Boolean);
 const a=norm(expected),b=norm(found);
 return a.some(x=>b.some(y=>x===y||(x.split(' ').length>=2&&y.split(' ').length>=2&&x.split(' ').slice(-1)[0]===y.split(' ').slice(-1)[0]&&x.split(' ').slice(-1)[0].length>3)));
}

function metadataCleanDescription(v){return String(v||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim().slice(0,3000)}
function metadataCandidateIdentifiers(candidate){
 if(Array.isArray(candidate.identifiers))return candidate.identifiers;
 return (candidate.isbns||[]).map(value=>({type:'isbn',value,normalized:metadataNormalizeIdentifier('isbn',value)}));
}
function metadataRankCandidate(candidate,context){
 const titleScore=metadataTitleSimilarity(context.title,candidate.title),candidateIds=metadataCandidateIdentifiers(candidate),contextIds=context.identifiers||[];
 let identifierMatch=null;
 for(const id of contextIds){
  if(candidateIds.some(other=>other.type===id.type&&metadataNormalizeIdentifier(other.type,other.value)===metadataNormalizeIdentifier(id.type,id.value))){identifierMatch=id;break}
 }
 const isbnMatch=!!(context.isbn&&candidate.isbns?.some(x=>metadataValidIsbn(x)===context.isbn))||identifierMatch?.type==='isbn';
 if(!identifierMatch&&isbnMatch)identifierMatch={type:'isbn',value:context.isbn,normalized:context.isbn};
 const authorMatch=metadataAuthorsMatch(context.authors,candidate.authors||[]);
 const specific=metadataTitleIsSpecific(context.title)&&metadataTitleIsSpecific(candidate.title);
 let score;
 if(identifierMatch?.type==='publisher_number'){
  // Exact publisher codes identify a specific edition and remain authoritative.
  score=titleScore>=.6?100:titleScore>=.35?96:92;
 }else if(identifierMatch?.type==='isbn'){
  // A result returned by an exact ISBN lookup is already a positive match.
  // Stop at the first provider that returns a record; do not require cross-catalog corroboration.
  score=100;
 }else if(identifierMatch){
  const compatible=!metadataTitleIsSpecific(context.title)||titleScore>=.35;
  score=compatible?(titleScore>=.6?100:92):38;
 }else{
  score=specific?Math.round(titleScore*66+(context.authors?.length?(authorMatch?28:0):8)+(context.publisher&&candidate.publisher&&metadataTextKey(context.publisher)===metadataTextKey(candidate.publisher)?4:0)+(context.year&&candidate.year===context.year?2:0)):Math.round(titleScore*50);
  if(context.authors?.length&&!authorMatch)score=Math.min(score,74);
  if(!context.authors?.length)score=Math.min(score,78);
  if(!specific)score=Math.min(score,65);
 }
 return{...candidate,score,titleSimilarity:Number(titleScore.toFixed(3)),authorMatch,isbnMatch,identifierMatch:identifierMatch||null,identifierType:identifierMatch?.type||null};
}
function metadataCandidateAccepted(candidate){
 return !!candidate&&candidate.score>=92&&(
  (!!candidate.identifierMatch&&candidate.score>=92)||
  (candidate.titleSimilarity>=.88&&candidate.authorMatch&&metadataTitleIsSpecific(candidate.title))
 );
}

function metadataCandidateFromGoogle(item){
 const v=item?.volumeInfo||{},ids=(v.industryIdentifiers||[]).map(x=>metadataValidIsbn(x.identifier)).filter(Boolean),date=String(v.publishedDate||'').match(/(?:18|19|20)\d{2}/);
 return{title:metadataTitleClean(v.title||''),authors:(v.authors||[]).map(metadataAuthorClean).filter(metadataAuthorUsable),isbns:[...new Set(ids)],identifiers:[...new Set(ids)].map(value=>({type:'isbn',value,normalized:value})),publisher:String(v.publisher||''),year:date?Number(date[0]):null,description:metadataCleanDescription(v.description),tags:(v.categories||[]).flatMap(x=>String(x).split(/[\/;|]/)).map(x=>x.trim()).filter(Boolean).slice(0,30),pageCount:v.pageCount||null,source:'Google Search',printType:String(v.printType||'').toUpperCase(),sourceId:item?.id||null,sourceUrl:v.infoLink||v.canonicalVolumeLink||null};
}

function metadataCandidateFromIsbnLab(book, queriedIsbn) {
 const returnedIsbns=[book?.isbn10,book?.isbn13].map(metadataValidIsbn).filter(Boolean);
 const isbns=[...new Set([queriedIsbn,...returnedIsbns].filter(Boolean))];
 const authors=(Array.isArray(book?.authors)?book.authors:[])
  .map(x=>metadataAuthorClean(typeof x==="string"?x:x?.name||""))
  .filter(metadataAuthorUsable);
 const publishers=(Array.isArray(book?.publishers)?book.publishers:[])
  .map(x=>typeof x==="string"?x:x?.name||"").filter(Boolean);
 const imprint=(Array.isArray(book?.imprint)?book.imprint:[])
  .map(x=>typeof x==="string"?x:x?.name||"").filter(Boolean);
 const subjects=(Array.isArray(book?.subjects)?book.subjects:[])
  .map(x=>typeof x==="string"?x:x?.name||"").filter(Boolean);
 const genres=(Array.isArray(book?.genres)?book.genres:[])
  .map(x=>typeof x==="string"?x:x?.name||"").filter(Boolean);
 const date=String(book?.publishDate||"").match(/(?:18|19|20)\d{2}/);
 const subtitle=String(book?.subtitle||"").trim();
 const sourceUrl=typeof book?.link==="string"&&/^https:\/\/www\.isbnlab\.com\//i.test(book.link)?book.link:null;
 const identifiers=isbns.map(value=>({type:"isbn",value,normalized:value}));
 return {
  title:metadataTitleClean(book?.title||""),
  authors,
  isbns,
  identifiers,
  publisher:publishers[0]||imprint[0]||"",
  year:date?Number(date[0]):null,
  description:metadataCleanDescription([subtitle?("Subtítulo: "+subtitle):"",book?.description||""].filter(Boolean).join("\n\n")),
  tags:[...new Set([...subjects,...genres])].slice(0,40),
  pageCount:Number(book?.numberOfPages)||null,
  source:"ISBNLab",
  printType:"BOOK",
  documentKind:"book",
  sourceId:book?.id!==undefined?String(book.id):queriedIsbn,
  sourceUrl
 };
}

const isbnLabResultCache=new Map();
let isbnLabRequestChain=Promise.resolve(),isbnLabLastRequest=0,isbnLabBackoffUntil=0,isbnLabPausedUntil=0,isbnLabPausedReason="";
async function isbnLabSearch(value) {
 const isbn=metadataValidIsbn(value);
 if(!isbn)return[];
 if(isbnLabResultCache.has(isbn))return isbnLabResultCache.get(isbn);
 if(Date.now()<isbnLabPausedUntil)throw new Error(isbnLabPausedReason||"ISBNLab temporalmente pausado.");
 const request=isbnLabRequestChain.then(async()=>{
  if(isbnLabResultCache.has(isbn))return isbnLabResultCache.get(isbn);
  if(Date.now()<isbnLabPausedUntil)throw new Error(isbnLabPausedReason||"ISBNLab temporalmente pausado.");
  if(Date.now()<isbnLabBackoffUntil)throw new Error("ISBNLab límite temporal; reintentar en "+Math.ceil((isbnLabBackoffUntil-Date.now())/1000)+" s");
  const wait=Math.max(0,1000-(Date.now()-isbnLabLastRequest));
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  isbnLabLastRequest=Date.now();
  const base=(c.pdfGatewayUrl||"").replace(/\/+$/,"");
  if(!base)throw new Error("Falta configurar el gateway de ISBNLab.");
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)throw new Error("Sesión vencida.");
  const endpoint=new URL(base+"/catalog/isbnlab");
  endpoint.searchParams.set("isbn",isbn);
  const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+session.access_token},signal:AbortSignal.timeout(16000)});
  let payload={};try{payload=await response.json()}catch{}
  if(response.status===404||payload.notFound){isbnLabResultCache.set(isbn,[]);return[];}
  if(response.status===429){
   const seconds=Math.max(1,Number(payload.retryAfterSeconds)||1);
   isbnLabBackoffUntil=Date.now()+seconds*1000;
   throw new Error("ISBNLab HTTP 429 · reintentar en "+seconds+" s");
  }
  if(!response.ok){
   const detail=payload.error||("ISBNLab gateway HTTP "+response.status);
   if(payload.code==="isbnlab_not_configured"||payload.code==="isbnlab_auth_error"){
    isbnLabPausedReason=detail;
    isbnLabPausedUntil=Date.now()+10*60*1000;
   }
   throw new Error(detail+(payload.detail?": "+payload.detail:""));
  }
  if(!payload.match||!payload.book){isbnLabResultCache.set(isbn,[]);return[];}
  const candidates=[metadataCandidateFromIsbnLab(payload.book,isbn)];
  isbnLabResultCache.set(isbn,candidates);
  return candidates;
 });
 isbnLabRequestChain=request.catch(()=>null);
 return request;
}

const googleBooksCache=new Map();
let googleBooksRequestChain=Promise.resolve(),googleBooksLastRequest=0,googleBooksBackoffUntil=0,googleBooksBrowserFallbackOnly=false;
async function googleBooksSearch(context){
 const isbn=metadataValidIsbn(context.isbn||"");
 const title=String(context.title||"").trim();
 const author=String(context.authors?.[0]||"").trim();
 if(!isbn&&!title)return[];
 const cacheKey=isbn?"isbn:"+isbn:"title:"+metadataTextKey(title)+"|author:"+metadataTextKey(author);
 if(googleBooksCache.has(cacheKey))return googleBooksCache.get(cacheKey);
 const request=googleBooksRequestChain.then(async()=>{
  if(googleBooksCache.has(cacheKey))return googleBooksCache.get(cacheKey);
  if(googleBooksBrowserFallbackOnly)throw new Error("Google Search HTTP 429 (detectado anteriormente en esta sesión) · se evitarán nuevas consultas automáticas; se usará la búsqueda desde el navegador.");
  if(Date.now()<googleBooksBackoffUntil)throw new Error("Google Search en pausa por límite temporal; reintentar en "+Math.ceil((googleBooksBackoffUntil-Date.now())/1000)+" s");
  const wait=Math.max(0,1000-(Date.now()-googleBooksLastRequest));
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  googleBooksLastRequest=Date.now();
  const base=(c.pdfGatewayUrl||"").replace(/\/+$/,"");
  if(!base)throw new Error("Falta configurar el gateway de Google Search.");
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)throw new Error("Sesión vencida.");
  const endpoint=new URL(base+"/catalog/google-books");
  if(isbn)endpoint.searchParams.set("isbn",isbn);
  else{
   endpoint.searchParams.set("title",title.slice(0,180));
   if(author)endpoint.searchParams.set("author",author.slice(0,120));
  }
  const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+session.access_token},signal:AbortSignal.timeout(16000)});
  let payload={};try{payload=await response.json()}catch{}
  if(response.status===429){
    googleBooksBrowserFallbackOnly=true;
    const seconds=Math.max(0,Number(payload.retryAfterSeconds)||0);
    if(seconds>0)googleBooksBackoffUntil=Date.now()+seconds*1000;
    throw new Error("Google Search HTTP 429 · "+(payload.error||"Google limitó la consulta automática desde el gateway; no significa que el ISBN no exista.")+(seconds>0?" · reintentar en "+seconds+" s":""));
   }
  if(!response.ok)throw new Error(payload.error||("Google Books gateway HTTP "+response.status));
  const candidates=(payload.items||[]).map(metadataCandidateFromGoogle).filter(x=>metadataTitleUsable(x.title));
  googleBooksCache.set(cacheKey,candidates);
  return candidates;
 });
 googleBooksRequestChain=request.catch(()=>null);
 return request;
}

async function openLibrarySearch(context){
 const isbn=metadataValidIsbn(context.isbn||'');
 const title=String(context.title||'').trim();
 const author=String(context.authors?.[0]||'').trim();
 if(!isbn&&!title)return[];
 const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
 if(!base)throw new Error('Falta configurar el gateway de Open Library.');
 const {data:{session}}=await db.auth.getSession();
 if(!session?.access_token)throw new Error('Sesión vencida.');
 const endpoint=new URL(base+'/catalog/open-library');
 if(isbn)endpoint.searchParams.set('isbn',isbn);
 else{
  endpoint.searchParams.set('title',title.slice(0,180));
  if(author)endpoint.searchParams.set('author',author.slice(0,120));
 }
 const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(16000)});
 let payload={};try{payload=await response.json()}catch{}
 if(!response.ok)throw new Error((payload.error||'Open Library gateway HTTP '+response.status)+(payload.detail?' · '+payload.detail:''));
 return(payload.docs||[]).map(x=>{
  const isbns=(x.isbn||[]).map(metadataValidIsbn).filter(Boolean);
  const sourceUrl=x.key?'https://openlibrary.org'+x.key:null;
  return{
   title:metadataTitleClean(x.title||''),
   authors:(x.author_name||[]).map(metadataAuthorClean).filter(metadataAuthorUsable),
   isbns,
   publisher:(x.publisher||[])[0]||'',
   year:Number(x.first_publish_year)||null,
   description:'',
   tags:(x.subject||[]).slice(0,30),
   pageCount:x.number_of_pages_median||null,
   source:'Open Library',
   printType:'BOOK',
   sourceId:x.key||null,
   sourceUrl,
   identifiers:isbns.map(value=>({type:'isbn',value,normalized:value}))
  };
 }).filter(x=>metadataTitleUsable(x.title));
}

async function isbnArgentinaSearch(value){
 const query=String(value||'').trim().slice(0,180);
 if(!query)return[];
 const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
 if(!base)throw new Error('Falta configurar el gateway de ISBN Argentina.');
 const {data:{session}}=await db.auth.getSession();
 if(!session?.access_token)throw new Error('Sesión vencida.');
 const endpoint=new URL(base+'/catalog/isbn-ar');
 endpoint.searchParams.set('textobu',query);
 const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(18000)});
 let payload={};try{payload=await response.json()}catch{}
 if(response.status===404||payload.notFound)return[];
 if(!response.ok){
  const detail=String(payload.detail||'').trim();
  const reason=payload.error||('ISBN Argentina gateway HTTP '+response.status);
  throw new Error(reason+(detail?' · '+detail:''));
 }
 return(payload.items||[]).map(item=>({
  ...item,
  source:item.source||'ISBN Argentina · Agencia Argentina de ISBN',
  sourceUrl:item.sourceUrl||payload.searchUrl||('https://www.isbn.org.ar/weblib/index.php?textobu='+encodeURIComponent(query)),
  identifiers:item.identifiers||metadataCandidateIdentifiers(item)
 })).filter(item=>metadataTitleUsable(item.title));
}


async function openLibraryLookupOclc(identifier){
 if(identifier?.type!=='oclc')return[];
 const number=String(identifier.value||'').replace(/\D/g,'');
 if(!/^\d{5,12}$/.test(number))return[];
 const bibkey='OCLC:'+number;
 const params=new URLSearchParams({bibkeys:bibkey,format:'json',jscmd:'data'});
 const response=await openLibraryFetch('https://openlibrary.org/api/books?'+params);
 if(!response.ok)throw new Error('Open Library OCLC HTTP '+response.status);
 const payload=await response.json(),record=payload?.[bibkey];
 if(!record||!metadataTitleUsable(record.title))return[];
 const rawIds=record.identifiers||{};
 const isbns=[...(rawIds.isbn_10||[]),...(rawIds.isbn_13||[]),...(rawIds.isbn||[])].map(metadataValidIsbn).filter(Boolean);
 const authors=(record.authors||[]).map(x=>metadataAuthorClean(x?.name||x)).filter(metadataAuthorUsable);
 const publishers=record.publishers||[];
 const publisher=publishers.length?String(publishers[0]?.name||publishers[0]||''):'';
 const date=String(record.publish_date||'').match(/(?:18|19|20)\d{2}/);
 const subjects=(record.subjects||[]).map(x=>String(x?.name||x||'')).filter(Boolean).slice(0,30);
 return[{
  title:metadataTitleClean(record.title),authors,isbns:[...new Set(isbns)],
  identifiers:[identifier,...[...new Set(isbns)].map(value=>({type:'isbn',value,normalized:value}))],
  publisher,year:date?Number(date[0]):null,description:'',tags:subjects,
  pageCount:Number(record.number_of_pages)||null,source:'Open Library · OCLC',
  printType:'BOOK',sourceId:record.url||bibkey,sourceUrl:record.url||null
 }];
}

async function crossrefLookupIdentifier(identifier){
 const type=identifier?.type,value=String(identifier?.value||'');
 if(type!=='doi'&&type!=='issn')return[];
 const url=type==='doi'?'https://api.crossref.org/works/'+encodeURIComponent(metadataNormalizeDoi(value)):'https://api.crossref.org/journals/'+encodeURIComponent(value.replace(/[^0-9Xx]/g,''));
 const response=await fetch(url,{signal:AbortSignal.timeout(9000)});
 if(!response.ok)throw new Error('Crossref HTTP '+response.status);
 const payload=await response.json(),m=payload?.message;if(!m)return[];
 if(type==='issn'){
  const title=metadataTitleClean(m.title||'');if(!metadataTitleUsable(title))return[];
  return[{title,authors:[],isbns:[],identifiers:[{type:'issn',value,normalized:metadataNormalizeIdentifier('issn',value)}],publisher:String(m.publisher||''),year:null,description:'',tags:['Publicaciones periódicas'],pageCount:null,source:'Crossref · ISSN',printType:'JOURNAL',documentKind:'periodical',sourceId:value}];
 }
 const title=metadataTitleClean((m.title||[])[0]||'');if(!metadataTitleUsable(title))return[];
 const authors=(m.author||[]).map(a=>[a.given,a.family].filter(Boolean).join(' ')).filter(metadataAuthorUsable);
 const date=m['published-print']?.['date-parts']?.[0]||m['published-online']?.['date-parts']?.[0]||m.created?.['date-parts']?.[0]||[];
 const identifiers=[{type:'doi',value,normalized:metadataNormalizeDoi(value)},...(m.ISSN||[]).map(x=>({type:'issn',value:x,normalized:metadataNormalizeIdentifier('issn',x)}))];
 return[{title,authors,isbns:(m.ISBN||[]).map(metadataValidIsbn).filter(Boolean),identifiers,publisher:String(m.publisher||''),year:Number(date[0])||null,description:metadataCleanDescription(m.abstract||''),tags:(m.subject||[]).slice(0,30),pageCount:null,source:'Crossref · DOI',printType:String(m.type||'').toUpperCase(),documentKind:m.type==='journal-article'?'article':m.type==='book'?'book':'unknown',sourceId:m.DOI||value}];
}
async function locLookupIdentifier(identifier){
 if(identifier?.type!=='ismn')return[];
 const url='https://www.loc.gov/search/?q='+encodeURIComponent('"'+identifier.value+'"')+'&fo=json&c=8';
 const response=await fetch(url,{signal:AbortSignal.timeout(9000)});if(!response.ok)throw new Error('Library of Congress HTTP '+response.status);
 const data=await response.json(),results=data.results||[],needle=String(identifier.normalized||identifier.value).replace(/[^0-9A-Z]/gi,'').toUpperCase();
 return results.filter(item=>JSON.stringify(item).replace(/[^0-9A-Z]/gi,'').toUpperCase().includes(needle)).map(item=>{
  const title=metadataTitleClean(item.title||'');
  const contributor=Array.isArray(item.contributor)?item.contributor:[item.contributor].filter(Boolean);
  const year=(String(item.date||'').match(/(?:18|19|20)\d{2}/)||[])[0];
  return{title,authors:contributor.map(metadataAuthorClean).filter(metadataAuthorUsable),isbns:[],identifiers:[identifier],publisher:String(item.publisher||''),year:Number(year)||null,description:metadataCleanDescription(item.description||''),tags:(item.subject||[]).flatMap(x=>String(x).split(/[;|]/)).map(x=>x.trim()).filter(Boolean),pageCount:null,source:'Library of Congress · ISMN',printType:'MUSIC',documentKind:'music_score',sourceId:item.id||item.url||null};
 }).filter(x=>metadataTitleUsable(x.title));
}
function metadataRismItemUrl(item){
 const raw=item?.['@id']||item?.id||item?.url||item?.uri||item?.resource||item?.href;
 const value=typeof raw==='object'?(raw?.['@id']||raw?.uri||raw?.url||raw?.id):raw;
 if(!value)return null;
 if(/^\d+$/.test(String(value)))return 'https://rism.online/sources/'+String(value);
 try{const url=new URL(String(value),'https://rism.online');return url.origin==='https://rism.online'&&/^\/sources\/\d+\/?$/.test(url.pathname)?url.href:null}catch{return null}
}
function metadataRismSearchItems(payload){
 const values=payload?.items||payload?.['@graph']||payload?.itemListElement||payload?.['hydra:member']||[];
 return Array.isArray(values)?values.map(x=>x?.item||x?.result||x).filter(x=>x&&typeof x==='object'):[];
}
function metadataRismFields(xml,tag,code='a'){
 return Array.from(xml.getElementsByTagNameNS('*','datafield')).filter(x=>x.getAttribute('tag')===tag)
  .flatMap(field=>Array.from(field.getElementsByTagNameNS('*','subfield')).filter(x=>x.getAttribute('code')===code)
  .map(x=>String(x.textContent||'').trim()).filter(Boolean));
}
async function rismLookupPublisherNumber(identifier,contexts=[]){
 if(identifier?.type!=='publisher_number'||!identifier.value)return[];
 const expected=metadataNormalizeIdentifier('publisher_number',identifier.value),compact=expected.replace(/[^0-9A-Z]/g,'');
 const codeQueries=[String(identifier.value).trim(),compact];
 const titleQueries=(contexts||[]).slice(0,2).map(context=>[context.title,context.authors?.[0]].filter(Boolean).join(' '));
 const queries=[...new Set([...codeQueries,...titleQueries])].filter(Boolean);
 const seen=new Set(),candidates=[];
 for(const query of queries){
  const params=new URLSearchParams({mode:'sources',q:query,rows:'20'});
  const response=await fetch('https://rism.online/search?'+params,{headers:{Accept:'application/ld+json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('RISM Online HTTP '+response.status);
  const payload=await response.json(),items=metadataRismSearchItems(payload);
  for(const item of items.slice(0,12)){
   const sourceUrl=metadataRismItemUrl(item);if(!sourceUrl||seen.has(sourceUrl))continue;seen.add(sourceUrl);
   let recordResponse;
   try{recordResponse=await fetch(sourceUrl,{headers:{Accept:'application/marcxml+xml'},signal:AbortSignal.timeout(8000)})}
   catch(error){console.info('RISM MARC record unavailable:',error?.message||error);continue}
   if(!recordResponse.ok)continue;
   const xml=new DOMParser().parseFromString(await recordResponse.text(),'application/xml');
   if(xml.querySelector('parsererror'))continue;
   const publisherNumbers=metadataRismFields(xml,'028','a');
   const exactMatch=publisherNumbers.some(value=>{const normalized=metadataNormalizeIdentifier('publisher_number',value);return normalized===expected||normalized.replace(/[^0-9A-Z]/g,'')===compact});
   if(!exactMatch)continue;
   const title=metadataTitleClean([...metadataRismFields(xml,'245','a'),...metadataRismFields(xml,'245','b')].join(' '));
   if(!metadataTitleUsable(title))continue;
   const authorValues=[100,110,700,710].flatMap(tag=>metadataRismFields(xml,String(tag),'a'));
   const authors=[...new Set(authorValues.map(metadataAuthorClean).filter(metadataAuthorUsable))].slice(0,10);
   const publisher=[...metadataRismFields(xml,'264','b'),...metadataRismFields(xml,'260','b')].find(Boolean)||'';
   const date=[...metadataRismFields(xml,'264','c'),...metadataRismFields(xml,'260','c')].join(' ');
   const year=Number((date.match(/(?:18|19|20)\d{2}/)||[])[0])||null;
   const isbns=[...new Set(metadataRismFields(xml,'020','a').map(metadataValidIsbn).filter(Boolean))];
   const field024=Array.from(xml.getElementsByTagNameNS('*','datafield')).filter(x=>x.getAttribute('tag')==='024');
   const ismns=[...new Set(field024.filter(field=>field.getAttribute('ind1')==='2').flatMap(field=>
    Array.from(field.getElementsByTagNameNS('*','subfield')).filter(x=>x.getAttribute('code')==='a')
     .map(x=>metadataValidIsmn(x.textContent||'')).filter(Boolean)))];
   const identifiers=[
    {type:'publisher_number',value:identifier.value,normalized:expected,source:'RISM Online · MARC 028',pages:[],occurrences:1,confidence:100,sourceRecord:sourceUrl},
    ...isbns.map(value=>({type:'isbn',value,normalized:value,source:'RISM Online · MARC 020',pages:[],occurrences:1,confidence:100,sourceRecord:sourceUrl})),
    ...ismns.map(value=>({type:'ismn',value,normalized:metadataNormalizeIdentifier('ismn',value),source:'RISM Online · MARC 024',pages:[],occurrences:1,confidence:100,sourceRecord:sourceUrl}))
   ];
   candidates.push({title,authors,isbns,identifiers,publisher,year,description:'Registro musical de RISM Online. Número editorial verificado en el campo MARC 028.',
    tags:['Música','Partituras'],pageCount:null,source:'RISM Online · número editorial (MARC 028)',
    sourceId:sourceUrl.split('/').filter(Boolean).pop(),sourceUrl,publisherNumber:identifier.value,printType:'MUSIC',documentKind:'music_score'});
  }
  if(candidates.length)break;
 }
 return candidates;
}
async function imslpLookupPublisherNumber(identifier,contexts=[]){
 if(identifier?.type!=='publisher_number'||!/^BA\s*\d/i.test(identifier.value))return[];
 const code=String(identifier.value).trim(),needle=String(identifier.normalized||identifier.value).replace(/[^0-9A-Z]/gi,'').toUpperCase();
 const queries=[code,...(contexts||[]).slice(0,2).map(x=>[x.title,code].filter(Boolean).join(' '))];
 const results=[],seen=new Set();
 for(const query of queries){
  const params=new URLSearchParams({action:'query',list:'search',srsearch:query,srnamespace:'0',srlimit:'8',format:'json',origin:'*'});
  const response=await fetch('https://imslp.org/api.php?'+params,{signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw new Error('IMSLP HTTP '+response.status);
  const data=await response.json();
  for(const item of data?.query?.search||[])if(!seen.has(item.title)){seen.add(item.title);results.push(item)}
 }
 return results.filter(x=>(String(x.title||'')+' '+String(x.snippet||'')).replace(/<[^>]*>/g,'').replace(/[^0-9A-Z]/gi,'').toUpperCase().includes(needle)).map(item=>{
  const raw=String(item.title||'').replace(/_/g,' '),m=raw.match(/^(.+?)\s*\(([^()]*)\)$/),title=metadataTitleClean(m?m[1]:raw),authorRaw=m?m[2].replace(/,/g,' '):'';
  return{title,authors:authorRaw?[metadataAuthorClean(authorRaw)]:[],isbns:[],identifiers:[identifier],publisher:'',year:null,description:metadataCleanDescription(String(item.snippet||'').replace(/<[^>]*>/g,' ')),tags:['Música','Partituras'],pageCount:null,source:'IMSLP · número editorial',printType:'MUSIC',documentKind:'music_score',sourceId:item.title};
 }).filter(x=>metadataTitleUsable(x.title));
}
function metadataMelosPersonNames(value){
 const generic=/^(?:autores? varios|varios autores|various authors|multiple authors|an[oó]nimos?|unknown)$/i;
 const entries=(Array.isArray(value)?value:[value]).flatMap(item=>
  String(item||'').split(/[\/;|\n]+/).map(part=>part.trim()).filter(Boolean)
 );
 const output=[],seen=new Set();
 for(let entry of entries){
  entry=entry
   .replace(/\s+(?:(?:y|e)\s+otros?|and\s+others?|et\s+al\.?)\s*$/i,'')
   .replace(/^[\s,;|]+|[\s,;|]+$/g,'')
   .replace(/\s+/g,' ')
   .trim();
  if(!entry||generic.test(metadataTextKey(entry))||entry.length>160)continue;
  const key=metadataTextKey(entry);
  if(seen.has(key))continue;
  seen.add(key);
  output.push(entry);
 }
 return output;
}
function metadataMelosAuthorList(product){
 const namedAuthors=metadataMelosPersonNames(product?.author||'');
 if(namedAuthors.length)return namedAuthors;
 return metadataMelosPersonNames(product?.collaborators||[]);
}

async function melosLookupPublisherNumber(identifier,trace=[]){
 if(identifier?.type!=='publisher_number'||!/^(?:BA|MEL)\s*[-.]?\s*\d{3,8}$/i.test(identifier.value||''))return[];
 const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
 if(!base)throw new Error('Falta configurar el gateway de catálogo.');
 const {data:{session}}=await db.auth.getSession();
 if(!session?.access_token)throw new Error('Sesión vencida.');
 const endpoint=new URL(base+'/catalog/melos');
 endpoint.searchParams.set('code',String(identifier.value).replace(/[^A-Z0-9]/gi,'').toUpperCase());
 const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+session.access_token}});
 let payload={};try{payload=await response.json()}catch{}
 if(!response.ok)throw new Error(payload.error||('Gateway Melos HTTP '+response.status)+(payload.detail?': '+payload.detail:''));
 if(!payload.match||!payload.product){
  trace.push({source:'Melos · catálogo oficial',identifier:identifier.value,results:0,note:'Sin producto con Cod exacto'+(payload.productCandidates!==undefined?' · '+payload.productCandidates+' candidatos examinados':''),url:payload.query||null});
  return[];
 }
 const product=payload.product,normalized=metadataNormalizeIdentifier('publisher_number',identifier.value);
 if(metadataNormalizeIdentifier('publisher_number',product.code)!==normalized){
  trace.push({source:'Melos · catálogo oficial',identifier:identifier.value,results:0,note:'El Cod de la ficha no coincide exactamente.'});
  return[];
 }
 const barcode=String(product.barcode||'').trim();
 const barcodeParts=barcode.split(/[,;\s]+/).filter(Boolean);
 const barcodeIsmn=barcodeParts.map(metadataValidIsmn).find(Boolean)||null;
 const barcodeIsbn=barcodeParts.map(metadataValidIsbn).find(Boolean)||null;
 const issuuIsbn=(String(product.issuuUrl||'').match(/(?:97[89]\d{10})/g)||[]).map(metadataValidIsbn).find(Boolean)||null;
 const identifiers=[
  {...identifier,value:product.code,normalized,source:'Melos · Cod verificado',sourceRecord:product.url,pages:identifier.pages||[],occurrences:identifier.occurrences||0,confidence:100}
 ];
 if(barcodeIsmn)identifiers.push({type:'ismn',value:barcodeIsmn,normalized:metadataNormalizeIdentifier('ismn',barcodeIsmn),source:'Melos · código de barras',sourceRecord:product.url,pages:[],occurrences:1,confidence:100});
 if(barcodeIsbn)identifiers.push({type:'isbn',value:barcodeIsbn,normalized:barcodeIsbn,source:'Melos · código de barras',sourceRecord:product.url,pages:[],occurrences:1,confidence:100});
 if(issuuIsbn&&!identifiers.some(x=>x.type==='isbn'&&x.value===issuuIsbn))identifiers.push({type:'isbn',value:issuuIsbn,normalized:issuuIsbn,source:'Melos · enlace Issuu',sourceRecord:product.issuuUrl,pages:[],occurrences:1,confidence:100});
 const tags=[...(Array.isArray(product.tags)?product.tags:[])].filter(Boolean);
 const melosBook=product.documentKind==='book';
 if(melosBook)tags.unshift('Libros');
 if(product.instrument)tags.unshift(product.instrument);
 if(!melosBook&&!tags.some(x=>metadataTextKey(x)==='partituras'))tags.unshift('Partituras');
 if(!tags.some(x=>metadataTextKey(x)==='musica'))tags.unshift('Música');
 // Prefer explicit names from "Autor/Marca". When that field is generic
 // ("Autores varios"), use the official "Colaboradores" names for author indexing.
 const authors=metadataMelosAuthorList(product);
 const catalogDetails={
  ...product,
  source:'Ediciones Melos · ficha oficial',
  verifiedCode:product.code,
  barcodeType:barcodeIsmn?'ISMN':barcodeIsbn?'ISBN':'Código de barras sin clasificar'
 };
 trace.push({source:'Melos · catálogo oficial',identifier:identifier.value,results:1,note:'Cod exacto verificado · '+(identifiers.length>1?'identificador normalizado recuperado':'ficha localizada'),url:product.url});
 return [{
  title:metadataTitleClean(product.title||''),
  authors,
  isbns:barcodeIsbn?[barcodeIsbn]:[],
  identifiers,
  publisher:product.publisher||'Ediciones Melos',
  year:null,
  description:String(product.description||''),
  tags:[...new Set(tags)],
  pageCount:null,
  source:'Ediciones Melos · catálogo oficial',
  sourceId:product.url,
  sourceUrl:product.url,
  printType:product.documentKind==='book'?'BOOK':'MUSIC',
  documentKind:product.documentKind||'music_score',
  catalogDetails
 }].filter(x=>metadataTitleUsable(x.title));
}

async function ricordiLookupPublisherNumber(identifier,trace=[]){
 if(identifier?.type!=='publisher_number'||!/^(?:BA|ERA)\s*[-.]?\s*\d{3,8}$/i.test(identifier.value||''))return[];
 const base=(c.pdfGatewayUrl||'').replace(/\/+$/,'');
 if(!base)throw new Error('Falta configurar el gateway de catálogo.');
 const {data:{session}}=await db.auth.getSession();
 if(!session?.access_token)throw new Error('Sesión vencida.');
 const endpoint=new URL(base+'/catalog/ricordi');
 endpoint.searchParams.set('code',String(identifier.value).replace(/[^A-Z0-9]/gi,'').toUpperCase());
 const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+session.access_token}});
 let payload={};try{payload=await response.json()}catch{}
 if(!response.ok)throw new Error(payload.error||('Gateway Ricordi HTTP '+response.status)+(payload.detail?': '+payload.detail:''));
 if(!payload.match||!payload.product){
  trace.push({source:'Ricordi · catálogo oficial',identifier:identifier.value,results:0,note:'No se encontró una ficha con ese código exacto.',url:payload.query||null});
  return[];
 }
 const product=payload.product,normalized=metadataNormalizeIdentifier('publisher_number',identifier.value);
 if(metadataNormalizeIdentifier('publisher_number',product.code)!==normalized){
  trace.push({source:'Ricordi · catálogo oficial',identifier:identifier.value,results:0,note:'El código de la ficha no coincide exactamente.'});
  return[];
 }
 const identifiers=[{...identifier,value:product.code,normalized,source:'Ricordi · código exacto verificado',sourceRecord:product.url,pages:identifier.pages||[],occurrences:identifier.occurrences||0,confidence:100}];
 const authors=metadataMelosPersonNames(product.author||'').map(metadataAuthorClean).filter(metadataAuthorUsable);
 trace.push({source:'Ricordi · catálogo oficial',identifier:identifier.value,results:1,note:'Código ERA exacto verificado',url:product.url||null});
 return [{
  title:metadataTitleClean(product.title||''),authors,isbns:[],identifiers,
  publisher:product.publisher||'Ricordi Argentina',year:null,description:'',
  tags:['Música','Partituras'],pageCount:null,source:'Ricordi · catálogo oficial',
  sourceId:product.url||product.code,sourceUrl:product.url||null,printType:'MUSIC',documentKind:'music_score'
 }].filter(x=>metadataTitleUsable(x.title));
}
async function lookupBibliographicCandidate(contexts,identifiers=[],documentKind='unknown',trace=[]){
 let best=null;
 const seenIsbnLookups=new Set();
 const scoreCandidates=(candidates,context)=>{
  const ranked=(candidates||[]).map(x=>metadataRankCandidate(x,{...context,identifiers})).sort((a,b)=>b.score-a.score);
  if(ranked[0]&&(!best||ranked[0].score>best.score))best=ranked[0];
 };
 const addTrace=(source,identifier,candidates,error=null,details={})=>trace.push({source,identifier:identifier?.value||'',results:(candidates||[]).length,error:error?String(error?.message||error).slice(0,240):null,...details});
 const identifierPriority={publisher_number:0,ismn:1,isbn:2,oclc:3,doi:4,issn:5};
 const orderedIdentifiers=[...(identifiers||[])].sort((a,b)=>(identifierPriority[a.type]??9)-(identifierPriority[b.type]??9));
 for(const identifier of orderedIdentifiers){
  if(identifier.type==='publisher_number'){
   let candidates=[];
   if(/^(?:BA|ERA)\s*[-.]?\s*\d{3,8}$/i.test(identifier.value||'')&&(identifier.value.toUpperCase().includes('ERA')||contexts.some(context=>metadataTextKey(context.publisher||'').includes('ricordi')))){
    try{candidates=await ricordiLookupPublisherNumber(identifier,trace)}
    catch(error){addTrace('Ricordi · catálogo oficial',identifier,[],error);console.info('Ricordi lookup unavailable:',error?.message||error)}
   }
   if(!candidates.length&&/^(?:BA|MEL)\s*[-.]?\s*\d{3,8}$/i.test(identifier.value||'')){
    try{candidates=await melosLookupPublisherNumber(identifier,trace)}
    catch(error){addTrace('Melos · catálogo oficial',identifier,[],error);console.info('Melos lookup unavailable:',error?.message||error)}
   }
   if(!candidates.length&&/^BA\s*[-.]?\s*\d{3,8}$/i.test(identifier.value||'')){
    try{candidates=await ricordiLookupPublisherNumber(identifier,trace)}
    catch(error){addTrace('Ricordi · catálogo oficial',identifier,[],error);console.info('Ricordi lookup unavailable:',error?.message||error)}
   }
   if(!candidates.length){
    try{candidates=await rismLookupPublisherNumber(identifier,contexts);addTrace('RISM Online',identifier,candidates)}
    catch(error){addTrace('RISM Online',identifier,[],error);console.info('RISM publisher-number lookup unavailable:',error?.message||error)}
   }
   if(!candidates.length){
    try{candidates=await imslpLookupPublisherNumber(identifier,contexts);addTrace('IMSLP',identifier,candidates)}
    catch(error){addTrace('IMSLP',identifier,[],error);console.info('IMSLP publisher-number lookup unavailable:',error?.message||error)}
   }
   for(const context of contexts.length?contexts:[{title:'',authors:[]}])scoreCandidates(candidates,context);
  }else if(identifier.type==='isbn'){
   const isbn=metadataValidIsbn(identifier.value);
   if(isbn&&!seenIsbnLookups.has(isbn)){
    seenIsbnLookups.add(isbn);
    const contextsForIsbn=contexts.length?contexts:[{title:'',authors:[]}];
    const providers=[
     {name:'ISBNLab · ISBN',run:()=>isbnLabSearch(isbn)},
     {name:'Google Books · ISBN',run:()=>googleBooksSearch({isbn})},
     {name:'Open Library · ISBN',run:()=>openLibrarySearch({isbn})},
     {name:'ISBN Argentina · ISBN',run:()=>isbnArgentinaSearch(isbn)}
    ];
    for(const provider of providers){
     try{
      const candidates=await provider.run();
      addTrace(provider.name,identifier,candidates,null,candidates.length?{}:{note:'Sin ficha para este ISBN'});
      if(!candidates.length)continue;
      const queryIdentifier={type:'isbn',value:isbn,normalized:isbn,source:provider.name+' · consulta exacta'};
      const enriched=candidates.map(candidate=>{
       const candidateIdentifiers=metadataCandidateIdentifiers(candidate);
       const hasQueryIsbn=candidateIdentifiers.some(item=>item.type==='isbn'&&metadataNormalizeIdentifier('isbn',item.value)===isbn);
       if(hasQueryIsbn)return candidate;
       return{
        ...candidate,
        isbns:[...new Set([...(candidate.isbns||[]),isbn])],
        identifiers:[...(candidate.identifiers||[]),queryIdentifier]
       };
      });
      const ranked=enriched.flatMap(candidate=>contextsForIsbn.map(context=>
       metadataRankCandidate(candidate,{...context,isbn,identifiers:[...(context.identifiers||identifiers||[]),queryIdentifier]})
      )).sort((a,b)=>b.score-a.score||b.titleSimilarity-a.titleSimilarity);
      if(ranked.length){
       best=ranked[0];
       return best;
      }
     }catch(error){
      addTrace(provider.name,identifier,[],error);
      console.info(provider.name+' lookup unavailable:',error?.message||error);
     }
    }
   }
  }else{
   try{
    let candidates=[];
    if(identifier.type==='doi'||identifier.type==='issn')candidates=await crossrefLookupIdentifier(identifier);
    else if(identifier.type==='ismn')candidates=await locLookupIdentifier(identifier);
    else if(identifier.type==='oclc')candidates=await openLibraryLookupOclc(identifier);
    addTrace(identifier.type==='doi'||identifier.type==='issn'?'Crossref':identifier.type==='ismn'?'Library of Congress':identifier.type==='oclc'?'Open Library · OCLC':'Identifier catalog',identifier,candidates);
    for(const context of contexts.length?contexts:[{title:'',authors:[]}])scoreCandidates(candidates,context);
   }catch(error){addTrace('Identifier lookup',identifier,[],error);console.info('Identifier lookup unavailable ('+identifier.type+'):',error?.message||error)}
  }
  if(best&&metadataCandidateAccepted(best))return best;
 }
 if(['periodical','article'].includes(documentKind))return best;
 for(const context of contexts){
  if(!context.title&&!context.isbn)continue;
  try{scoreCandidates(await googleBooksSearch(context),context);if(best&&metadataCandidateAccepted(best))return best}catch(e){console.info('Google Books lookup unavailable:',e?.message||e)}
 }
 for(const context of contexts){
  if(!context.title&&!context.isbn)continue;
  try{scoreCandidates(await openLibrarySearch(context),context);if(best&&metadataCandidateAccepted(best))return best}catch(e){console.info('Open Library lookup unavailable:',e?.message||e)}
 }
 return best;
}
function metadataDetectDocumentKind(filename,text,catalogMatch,identifiers=[]){
 const s=metadataTextKey(String(filename||'')+' '+String(text||'').slice(0,16000));
 const types=new Set((identifiers||[]).map(x=>x.type));
 if(types.has('ismn')||types.has('publisher_number'))return'music_score';
 if(types.has('issn'))return'periodical';
 if(types.has('doi')&&/\b(abstract|journal|article|articulo|research paper|preprint)\b/.test(s))return'article';
 if(/\b(factura|invoice|recibo|presupuesto|contrato|curriculum|curriculum vitae|diapositivas|presentacion|formulario|certificado|extracto bancario|orden de compra)\b/.test(s))return'other';
 if(/\b(revista|magazine|journal|boletin|newsletter|periodical|issn)\b/.test(s))return'periodical';
 if(/\b(tesis|dissertation|tesina|trabajo final|doctoral thesis)\b/.test(s))return'academic';
 if(/\b(articulo|article|research paper|preprint|doi 10)\b/.test(s))return'article';
 if(/\b(partitura|sheet music|score|songbook|cancionero|coros mixtos|coro|piano|pianoforte|guitarra|guitarras|guitar|violin|viola|violoncello|violonchelo|flauta|flute|organ|organo|clarinete|clarinet|saxofon|saxophone|malambo|zamba|vidalita|chacarera|milonga|gymnopedie|claire de lune|clair de lune|nocturne|nocturno|preludio|prelude|sonata|suite|etude|estudio musical|vals|waltz|mazurka|polonaise)\b/.test(s))return'music_score';
 if(/\b(manual de usuario|user manual|instrucciones de uso|reglamento|guia de usuario)\b/.test(s))return'manual';
 if(/\b(diccionario|enciclopedia|atlas|catalogo)\b/.test(s))return'reference';
 if(catalogMatch&&catalogMatch.score>=92&&catalogMatch.printType==='BOOK')return'book';
 return'unknown';
}
function metadataBuildTags({filename='',text='',kind='unknown',catalog=null,accepted=false,embeddedTags=[],publisher='',identifiers=[]}){
 const out=[],seen=new Set(),add=value=>{
  const tag=String(value||'').replace(/\s+/g,' ').trim(),key=metadataTextKey(tag);
  if(!tag||!key||seen.has(key)||tag.length>60)return;
  seen.add(key);out.push(tag);
 };
 if(accepted&&catalog)for(const tag of catalog.tags||[])add(tag);
 for(const tag of embeddedTags||[])add(tag);
 if(kind==='music_score'){add('Música');add('Partituras')}
 if(kind==='periodical')add('Publicaciones periódicas');
 if(kind==='article')add('Artículos');
 if(kind==='academic')add('Trabajos académicos');
 if(kind==='manual')add('Manuales y guías');
 if(kind==='reference')add('Obras de referencia');
 const s=metadataTextKey([filename,text.slice(0,18000),(catalog?.tags||[]).join(' ')].join(' '));
 const instruments=[
  [/\b(piano|pianoforte)\b/,'Piano'],
  [/\b(guitarra|guitarras|guitar|guitars)\b/,'Guitarra'],
  [/\b(violin|viola|violoncello|violonchelo|cello)\b/,'Cuerdas'],
  [/\b(flauta|flute|piccolo)\b/,'Vientos · flauta'],
  [/\b(clarinete|clarinet|oboe|fagot|bassoon)\b/,'Vientos · maderas'],
  [/\b(trompeta|trumpet|trombon|trombone|corno|horn)\b/,'Vientos · metales'],
  [/\b(organ|organo)\b/,'Órgano'],
  [/\b(voz|vocal|canto|soprano|alto|tenor|baritono|bajo|coral|coro|coros)\b/,'Voz y coro']
 ];
 if(kind==='music_score')for(const [re,tag] of instruments)if(re.test(s))add(tag);
 const genres=[
  [/\b(jazz|bebop|swing|ragtime)\b/,'Jazz'],
  [/\b(tango|milonga)\b/,'Tango'],
  [/\b(zamba|malambo|vidalita|chacarera|folklore|folclore|gato|cueca)\b/,'Folklore argentino'],
  [/\b(baroque|barroco)\b/,'Barroco'],
  [/\b(classical|clasica|clasico|musica clasica)\b/,'Música clásica'],
  [/\b(romantic|romantico|romantica)\b/,'Romanticismo'],
  [/\b(blues)\b/,'Blues']
 ];
 for(const [re,tag] of genres)if(re.test(s))add(tag);
 if(/barenreiter/.test(metadataTextKey(publisher)))add('Bärenreiter');
 return out.slice(0,24);
}
function metadataCategoryFromTags(tags,kind){
 const s=metadataTextKey((tags||[]).join(' '));
 if(kind==='music_score'){
  if(s.includes('guitarra'))return'Partituras para guitarra';
  if(s.includes('piano'))return'Partituras para piano';
  if(s.includes('voz y coro')||s.includes('coro'))return'Partituras corales';
  return'Partituras';
 }
 if(s.includes('guitarra')||s.includes('guitar'))return'Partituras para guitarra';
 if(s.includes('piano'))return'Música para piano';
 if(s.includes('jazz'))return'Jazz';
 if(s.includes('musica')||s.includes('music'))return'Música';
 if(kind==='academic')return'Trabajos académicos';
 if(kind==='article')return'Artículos';
 if(kind==='periodical')return'Publicaciones periódicas';
 if(kind==='manual')return'Manuales y guías';
 if(kind==='reference')return'Obras de referencia';
 return'General';
}
function metadataKindLabel(kind){return({book:'Libro',academic:'Tesis / trabajo académico',article:'Artículo',music_score:'Partitura / cancionero',periodical:'Revista / publicación periódica',manual:'Manual / guía',reference:'Obra de referencia',other:'Otro tipo de documento',unknown:'Sin clasificar'})[kind]||'Sin clasificar'}
function metadataMatchLabel(status,confidence){const score=confidence===null||confidence===undefined?'':(' · '+confidence+'%');return({matched:'Catálogo coincidente'+score,review:'Coincidencia para confirmar'+score,unmatched:'Sin coincidencia',non_book:'Posible documento no bibliográfico',duplicate:'Posible duplicado'+score})[status]||'Sin revisar'}
function metadataSourceLabel(source){return({filename:'Nombre del archivo',embedded:'Metadatos internos del PDF',pdf_text:'Texto extraído del PDF',manual:'Revisión manual'})[source]||'Sin especificar'}
async function analyzeStoredDocument(id,showToast=true,tokenOverride=null,additionalCandidates=[]){
 let d=books.find(x=>x.id===id)||pendingDocs.find(x=>x.id===id);
 if(!d){
  const{data:row,error}=await db.from('documents').select('id,title,authors,publication_year,category,page_count,size_bytes,file_fingerprint,provider,description,tags,isbn,publisher,metadata_source,metadata_reviewed,metadata_status,metadata_error,upload_status,original_filename,metadata_match_status,metadata_confidence,metadata_candidate,document_kind,bibliographic_identifiers,metadata_evidence').eq('id',id).single();
  if(error||!row)throw error||new Error('Documento no encontrado.');
  d={...row,fileFingerprint:row.file_fingerprint||null,year:row.publication_year||'',authors:row.authors||[],tags:row.tags||[],metadataSource:row.metadata_source||'filename',metadataReviewed:!!row.metadata_reviewed,uploadStatus:row.upload_status||'stored',originalFilename:row.original_filename||'',bibliographicIdentifiers:row.bibliographic_identifiers||[],metadataEvidence:row.metadata_evidence||{}};
 }
 if(d.provider!=='r2')return{};
 if(d.uploadStatus&&d.uploadStatus!=='stored')throw new Error('El PDF todavía no está marcado como guardado en R2.');
 const{data:{session}}=await db.auth.getSession(),token=tokenOverride||session?.access_token;
 if(!token)throw new Error('Sesión vencida.');
 const originalFilename=String(d.originalFilename||d.original_filename||'').trim();
 const filename=metadataParseFilename(originalFilename||d.title||'');
 const existingIdentifiers=Array.isArray(d.bibliographicIdentifiers)?d.bibliographicIdentifiers:(Array.isArray(d.bibliographic_identifiers)?d.bibliographic_identifiers:[]);
 const pdfjs=await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');
 pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
 const url=(c.pdfGatewayUrl||'').replace(/\/+$/,'')+'/pdf/'+encodeURIComponent(id);
 const task=pdfjs.getDocument({url,httpHeaders:{Authorization:'Bearer '+token},withCredentials:false,disableAutoFetch:true,disableStream:true,rangeChunkSize:65536});
 try{
  const pdf=await task.promise,meta=await pdf.getMetadata(),info=meta?.info||{},pageLines=[],sampledPages=metadataSamplePages(pdf.numPages);
  for(const pageNumber of sampledPages){
   const page=await pdf.getPage(pageNumber),content=await page.getTextContent();
   pageLines.push(...metadataPageLines(content.items,pageNumber));
  }
  const text=pageLines.map(x=>x.text).join('\n');
  const normalized=[text,info.Subject||'',info.Keywords||''].join('\n').replace(/[\t\u00a0]+/g,' ').replace(/ {2,}/g,' ').replace(/\r/g,'\n');
  const firstPageLines=pageLines.filter(x=>x.page<=5);
  const titleLines=firstPageLines.filter(x=>metadataTitleUsable(x.text)&&metadataTitleIsSpecific(x.text)&&!metadataNameLike(x.text));
  const maxFont=Math.max(1,...titleLines.filter(x=>x.page<=2).map(x=>x.font));
  titleLines.sort((a,b)=>{
   const score=x=>(x.font/maxFont)*4+(x.page===1?2.5:x.page===2?1.5:x.page===3?0.75:0)-Math.max(0,x.text.length-80)/80;
   return score(b)-score(a);
  });
  const embeddedTitle=metadataTitleClean(info.Title||''),pageTitle=titleLines[0]?.text||'';
  const extractedTitle=metadataTitleIsSpecific(embeddedTitle)&&metadataTitleUsable(embeddedTitle)?embeddedTitle:pageTitle;
  const authorCandidates=[...(filename.authors||[])];
  const authorLabel=/^(?:autor(?:es)?|por|escrito por|written by|by|compositor(?:es)?|composer|composed by|m[uú]sica de|letra y m[uú]sica|lyrics(?: and music)? by|arr(?:eglo)?(?: de| by)?)\s*[:\-]?\s*(.{3,120})$/i;
  for(const line of firstPageLines){
   const match=line.text.match(authorLabel);
   if(match){const value=metadataAuthorClean(match[1]);if(metadataAuthorUsable(value))authorCandidates.push(value)}
   else if(metadataNameLike(line.text)&&metadataTextKey(line.text)!==metadataTextKey(extractedTitle)&&metadataTextKey(line.text)!==metadataTextKey(filename.title))authorCandidates.push(metadataAuthorClean(line.text));
  }
  const infoAuthor=String(info.Author||'').trim();
  if(infoAuthor&&!/[�]/.test(infoAuthor)&&infoAuthor.length<=120)authorCandidates.unshift(...infoAuthor.split(/[;,]/).map(metadataAuthorClean).filter(metadataAuthorUsable));
  const pdfAuthors=[...new Set(authorCandidates)].slice(0,10);
  const extractedIdentifiers=metadataExtractIdentifiers(normalized,pageLines);
  const identifiers=metadataUniqueIdentifiers([...existingIdentifiers.filter(x=>x.source==='manual'),...extractedIdentifiers]);
  const isbn=identifiers.find(x=>x.type==='isbn')?.value||metadataValidIsbn(d.isbn)||null;
  const pdfYear=metadataExtractYear(normalized);
  const publisherLine=pageLines.find(x=>/^(?:editorial|ediciones|publisher|published by)\b/i.test(x.text)&&!/(?:copyright|derechos reservados)/i.test(x.text));
  const repeatedLines=metadataExtractRepeatedLines(pageLines);
  const repeatedText=repeatedLines.map(x=>x.text).join(' ');
  const knownPublishers=[
   [/\bBärenreiter\b/i,'Bärenreiter'],[/\bUniversal Edition\b/i,'Universal Edition'],[/\bHenle Verlag\b/i,'G. Henle Verlag'],
   [/\bSchott\b/i,'Schott Music'],[/\bRicordi\b/i,'Ricordi'],[/\bDurand\b/i,'Durand'],[/\bPeters Edition\b/i,'Edition Peters'],
   [/\bBoosey\s*&?\s*Hawkes\b/i,'Boosey & Hawkes'],[/\bHal Leonard\b/i,'Hal Leonard']
  ];
  const knownPublisher=knownPublishers.find(([re])=>re.test(repeatedText+' '+normalized));
  const pdfPublisher=publisherLine
   ?publisherLine.text.replace(/^(?:editorial|ediciones|publisher|published by)\s*[:\-]?\s*/i,'').replace(/\s+(?:buenos aires|madrid|barcelona|argentina|españa)\b.*$/i,'').trim().slice(0,160)
   :(knownPublisher?.[1]||'');
  const embeddedTags=[...String(info.Keywords||'').split(/[,;|]/),...String(info.Subject||'').split(/[,;|]/)].map(x=>x.trim()).filter(x=>x.length>1&&x.length<80);
  const filenameTitle=metadataTitleIsSpecific(filename.title)&&metadataTitleUsable(filename.title)?filename.title:'';
  const fallbackTitle=metadataTitleIsSpecific(extractedTitle)&&metadataTitleUsable(extractedTitle)?extractedTitle:(metadataTitleIsSpecific(d.title)&&metadataTitleUsable(d.title)?metadataTitleClean(d.title):'');
  const primaryTitle=filenameTitle||fallbackTitle;
  const titles=[primaryTitle,extractedTitle].filter((x,i,a)=>x&&metadataTitleIsSpecific(x)&&a.findIndex(y=>metadataTextKey(y)===metadataTextKey(x))===i);
  const frontMatterText=[firstPageLines.map(x=>x.text).join(' '),info.Subject||'',info.Keywords||''].join(' ');
  const kind=metadataDetectDocumentKind(originalFilename||d.title,frontMatterText,null,identifiers);
  const contexts=titles.map(title=>({title,authors:pdfAuthors,isbn,publisher:pdfPublisher,year:pdfYear,identifiers}));
  const lookupTrace=[];
  const external=await lookupBibliographicCandidate(contexts,identifiers,kind,lookupTrace);
  const accepted=metadataCandidateAccepted(external);
  const detectedPublisherId=identifiers.find(x=>x.type==='publisher_number');
  const exactMelosMatch=accepted&&external?.source==='Ediciones Melos · catálogo oficial'&&
   external.identifierMatch?.type==='publisher_number'&&
   metadataNormalizeIdentifier('publisher_number',external.catalogDetails?.verifiedCode||'')===
   metadataNormalizeIdentifier('publisher_number',detectedPublisherId?.value||'');
  const finalKind=exactMelosMatch&&external?.documentKind?external.documentKind:(kind==='unknown'&&accepted?(external.documentKind||(external.printType==='BOOK'?'book':'unknown')):kind);
  const proposedTitle=accepted?external.title:primaryTitle;
  // On an exact Melos code match, never fall back to PDF text for fields absent from the official record.
  const proposedAuthors=exactMelosMatch
   ?(String(external.catalogDetails?.author||'').trim()?[metadataAuthorClean(external.catalogDetails.author)]:[])
   :(accepted&&external.authors?.length?external.authors:pdfAuthors);
  const persistedIdentifiers=accepted
   ?metadataUniqueIdentifiers(exactMelosMatch?(external?.identifiers||[]):[...identifiers,...(external?.identifiers||[])])
   :identifiers;
  const duplicateBase={id,title:proposedTitle||d.title,authors:proposedAuthors,isbn:isbn||external?.isbns?.[0]||d.isbn,bibliographicIdentifiers:persistedIdentifiers,fileFingerprint:d.fileFingerprint||d.file_fingerprint||null};
  const possibleDuplicates=[...books,...pendingDocs,...additionalCandidates].filter(other=>other&&other.id!==id&&bookDuplicateMatch(duplicateBase,[other]));
  const manual=d.metadataReviewed||d.metadata_reviewed||d.metadataSource==='manual'||d.metadata_source==='manual';
  const publisherId=detectedPublisherId;
  const worldcatQuery=publisherId?'mn='+String(publisherId.value).replace(/[^0-9A-Z]/gi,'').toLowerCase():null;
  const updates={page_count:pdf.numPages,metadata_error:null,metadata_checked_at:new Date().toISOString(),metadata_evidence:{
   pageCount:pdf.numPages,sampledPages,
   extractedTitle:exactMelosMatch?external.title:extractedTitle,
   filenameTitle:filename.title,
   authors:exactMelosMatch?proposedAuthors:pdfAuthors,
   identifiers:persistedIdentifiers,
   repeatedLines,
   publisher:exactMelosMatch?(external.publisher||''):pdfPublisher,
   year:exactMelosMatch?null:pdfYear,
   ...(exactMelosMatch?{metadataAuthority:'Ediciones Melos · código exacto verificado',pdfExtracted:{title:extractedTitle,filenameTitle:filename.title,authors:pdfAuthors,identifiers,publisher:pdfPublisher,year:pdfYear,repeatedLines}}:{}),
   catalogLookup:{attempts:lookupTrace,selected:external?{source:external.source,sourceUrl:external.sourceUrl||null,matchedIdentifier:external.identifierMatch||null,recoveredIdentifiers:external.identifiers||[]}:null,noExactMatch:!external,worldcatQuery},
   melosCatalog:exactMelosMatch?external.catalogDetails:null
  }};
  if(exactMelosMatch){
   // Exact publisher-number match makes the official catalog the source of truth.
   updates.title=String(external.title||'').slice(0,300);
   updates.authors=proposedAuthors.slice(0,20);
   updates.isbn=external.isbns?.[0]?metadataValidIsbn(external.isbns[0]):null;
   updates.publisher=String(external.publisher||'').slice(0,200)||null;
   updates.publication_year=external.year||null;
   updates.description=String(external.description||'');
   const tags=metadataBuildTags({filename:'',text:'',kind:finalKind,catalog:external,accepted:true,embeddedTags:[],publisher:external.publisher||'',identifiers:persistedIdentifiers});
   updates.tags=tags;
   updates.category=metadataCategoryFromTags(tags,'music_score');
   updates.bibliographic_identifiers=persistedIdentifiers;
   updates.metadata_source='pdf_text';
   updates.metadata_reviewed=false;
  }else if(!manual){
   if(metadataTitleUsable(proposedTitle))updates.title=proposedTitle.slice(0,300);
   if(proposedAuthors.length)updates.authors=proposedAuthors.slice(0,20);
   else if((d.authors||[]).length&&!pdfAuthors.length)updates.authors=[];
   if(isbn)updates.isbn=metadataValidIsbn(isbn);
   else if(accepted&&external.isbns?.[0])updates.isbn=metadataValidIsbn(external.isbns[0]);
   if((accepted&&external.publisher)||pdfPublisher)updates.publisher=String((accepted&&external.publisher)||pdfPublisher).slice(0,200);
   if((accepted&&external.year)||pdfYear)updates.publication_year=(accepted&&external.year)||pdfYear;
   const tags=metadataBuildTags({filename:originalFilename||filename.raw,text:normalized,kind:finalKind,catalog:external,accepted,embeddedTags,publisher:(accepted&&external.publisher)||pdfPublisher,identifiers});
   if(tags.length)updates.tags=tags;
   if(accepted&&external.description&&!d.description)updates.description=external.description;
   if(!d.category||d.category==='General'||accepted||finalKind!=='unknown')updates.category=metadataCategoryFromTags(tags,finalKind);
   updates.bibliographic_identifiers=persistedIdentifiers;
   updates.metadata_source=(identifiers.length||pdfPublisher||pdfYear||pageTitle)?'pdf_text':(embeddedTitle||infoAuthor||embeddedTags.length?'embedded':'filename');
   updates.metadata_reviewed=false;
  }else{
   updates.metadata_source='manual';
   updates.metadata_reviewed=true;
  }
  const visibleCandidate=external&&external.score>=72?external:null;
  const matchStatus=possibleDuplicates.length?'duplicate':accepted?'matched':visibleCandidate?'review':finalKind==='other'||finalKind==='periodical'||finalKind==='article'?'non_book':'unmatched';
  updates.metadata_match_status=matchStatus;
  const previousConfidence=d.metadataConfidence??d.metadata_confidence??null;
  const effectiveConfidence=external?.score??(Number(previousConfidence)===100?100:null);
  updates.metadata_confidence=effectiveConfidence;
  updates.document_kind=finalKind;
  updates.metadata_candidate=visibleCandidate&&!accepted?{
   ...visibleCandidate,
   evidence:{
    filename:filename.raw,filenameTitle:filename.title,filenameAuthors:filename.authors,
    firstPagesTitle:extractedTitle,firstPagesAuthors:pdfAuthors,isbnFound:isbn,publisherFound:pdfPublisher,
    yearFound:pdfYear,identifiersFound:identifiers,repeatedLines,repeatedPageCount:sampledPages.length,sampledPages
   }
  }:null;
  updates.metadata_status=manual||accepted?'complete':'partial';
  if(possibleDuplicates.length)updates.metadata_error='Posible coincidencia con "'+String(possibleDuplicates[0].title||'otro registro')+'". Verificá si son copias o ediciones distintas.';
  else if(matchStatus==='review')updates.metadata_error='Se encontró una posible coincidencia de catálogo de '+external.score+'/100. Confirmá título, autor e identificadores antes de aplicarla.';
  else if(matchStatus==='non_book')updates.metadata_error='El documento parece ser una publicación no monográfica. Revisá su tipo antes de publicarlo.';
  const confidence100=Number(effectiveConfidence)===100;
  const autoPublished=confidence100&&!possibleDuplicates.length&&(d.uploadStatus||d.upload_status)==='stored';
  updates.metadata_evidence.autoPublication={
   eligible:confidence100,
   published:autoPublished,
   reason:autoPublished?'Confianza de metadatos 100/100: publicación automática':
    possibleDuplicates.length?'Bloqueado por posible duplicado':
    (d.uploadStatus||d.upload_status)!=='stored'?'El PDF todavía no está guardado':'La confianza no llegó a 100/100'
  };
  if(autoPublished)updates.is_published=true;
  const{error}=await db.from('documents').update(updates).eq('id',id);
  if(error)throw error;
  return{...updates,possibleDuplicates,candidate:external||null,accepted,kind:finalKind,identifiers,repeatedLines,sampledPages};
 }finally{try{await task.destroy()}catch{}}
}

async function signOut(){if(live)await db.auth.signOut();notifications=[];coverSessionEpoch++;if(coverObserver){coverObserver.disconnect();coverObserver=null}coverQueue=[];coverThumbnailCache.clear();coverThumbnailPending.clear();coverThumbnailFailed.clear();me=null;books=[];pendingDocs=[];users=[];collections=[];profesorado.reset();selectedFiles=[];role='student';page='home';query='';sortBy='title';sortDir='asc';viewMode='grid';density=3;filterCollection='';filterCategory='';filterTags.clear();favs.clear();favoriteMutations.clear();selectedInstallerFiles=[];history=[];bookAdminStatus='all';selectedBookIds.clear();login()}

async function startLibrary(){
 try{
  db.auth.onAuthStateChange((event,nextSession)=>{
   if(event==='PASSWORD_RECOVERY'){
    passwordRecoveryMode=true;
    passwordRecoveryEventReceived=true;
    passwordRecoveryForm();
    return;
   }
   if(!nextSession&&me)login();
  });
  const {data:{session},error}=await db.auth.getSession();
  if(error)throw error;
  if(passwordRecoveryMode){
   if(passwordRecoveryEventReceived&&session)passwordRecoveryForm();
   else login('El enlace de recuperación no pudo validarse o ya venció. Solicitá uno nuevo desde “¿Olvidaste tu contraseña?”.');
   return;
  }
  if(passwordRecoveryEventReceived){
   if(session)passwordRecoveryForm();
   else login('El enlace de recuperación no pudo validarse o ya venció. Solicitá uno nuevo.');
   return;
  }
  if(session)await loadUser(session.user);else login();
 }catch(error){
  console.error('Library startup failed:',error);
  if(passwordRecoveryMode||passwordRecoveryEventReceived)login('No se pudo validar el enlace de recuperación. Solicitá uno nuevo.');
  else login('No se pudo completar la carga de la biblioteca. Volvé a ingresar. Detalle: '+(error?.message||'error inesperado'));
 }
}
if(live)startLibrary();else login();