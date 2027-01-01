'use strict';
const VERSION='1.2.1+1377f5d151b4', URL_BASE='https://dvfnbeuwnuvnynrgvugf.supabase.co', KEY='sb_publishable_gYpZD45D4IhyVb1HaxaBtw_ZH7v5hgq', BUCKET='project-attachments';
const SOURCE_COMMIT='1377f5d151b4325da37cb96f713d84ca15887df8';
const api=window.supabase?.createClient(URL_BASE,KEY,{auth:{storageKey:'wbb-project-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), id=()=>crypto.randomUUID(), today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'}), now=()=>new Date().toISOString(), statuses=['Idea','Planning','In Progress','On Hold','Completed'], colors={Lavender:['#6858be','#eae6fc'],Sage:['#387b62','#dceee5'],Sky:['#3d74ac','#dceafa'],Rose:['#a35479','#f4e3ec']};
const empty=()=>({projects:[],categories:[],prefs:{font:100,accent:'Lavender',dark:false}}), makeProject=name=>({id:id(),name,status:'Idea',category:'',description:'',objectives:'',scope:'',start:'',due:'',plan:'',tasks:[],phases:[],logs:[],resources:[],deliverables:[],reviews:[],updated:now()}), makeTask=name=>({id:id(),name,description:'',notes:'',start:'',due:'',done:false,taskStatus:'todo',subtasks:[],createdAt:now(),updatedAt:now()});
const leaves=tasks=>tasks.flatMap(t=>t.subtasks?.length?leaves(t.subtasks):[t]), allTasks=p=>[...p.tasks,...p.phases.flatMap(x=>x.tasks)], counts=tasks=>{let a=leaves(tasks);return {total:a.length,done:a.filter(x=>x.done).length,pct:a.length?Math.round(100*a.filter(x=>x.done).length/a.length):null}}, complete=t=>{const c=counts([t]);return c.total>0&&c.done===c.total};
const TASK_COLUMNS=[['todo','To Do'],['in-progress','In Progress'],['completed','Completed']];
function taskStatus(t){
 if(complete(t))return 'completed';
 if(t.taskStatus==='in-progress'||(t.subtasks||[]).some(x=>taskStatus(x)!=='todo'))return 'in-progress';
 return 'todo';
}
// done is authoritative for leaves; do not migrate or mutate old snapshots on load.
function setDone(t,v){if(t.done!==v||t.taskStatus!==(v?'completed':'todo'))t.updatedAt=now();t.done=v;t.taskStatus=v?'completed':'todo';(t.subtasks||[]).forEach(x=>setDone(x,v))}
function setTaskStatus(t,v){
 if(!TASK_COLUMNS.some(([key])=>key===v)||taskStatus(t)===v)return false;
 if(v==='completed'){setDone(t,true);return true}
 if(v==='todo'){
   if(t.subtasks?.length&&counts([t]).done>0&&!confirm('Move to To Do and reopen completed subtasks?'))return false;
   setDone(t,false);return true;
 }
 // Starting a partially complete group keeps its existing completed subtasks.
 // Reopening a fully complete group explicitly reopens all leaves.
 if(complete(t))setDone(t,false);
 t.done=false;t.taskStatus='in-progress';t.updatedAt=now();return true;
}
function boardItems(p){return [...p.tasks.map(t=>({t,phase:null})),...p.phases.flatMap(phase=>phase.tasks.map(t=>({t,phase})))]}
function taskStatusOptions(t){return TASK_COLUMNS.map(([key,label])=>'<option value="'+key+'" '+(taskStatus(t)===key?'selected':'')+'>'+label+'</option>').join('')}
function statusName(t){return TASK_COLUMNS.find(([key])=>key===taskStatus(t))[1]}
let state=empty(), user=null, rev=0, dirty=false, saving=false, conflict=false, remote=null, started=false, timer, page='Projects', pid=null, tid=null, activeTab='Overview', projectFiles=false, notesEditing=false, boardScroll=0, search='', message='', cacheOk=true, editDepth=0;
const app=$('#app'), nav=$('#nav'), dlg=$('#dialog'), curr=()=>state.projects.find(p=>p.id===pid), cacheKey=()=>user?'wbb-project-data-v1:'+user.id:null;
function syncText(t){$('#sync').textContent=t}
function persist(){if(!user)return;try{localStorage.setItem(cacheKey(),JSON.stringify({state,rev,dirty}));cacheOk=true}catch(e){cacheOk=false;syncText('Local storage unavailable — keep app open')}}
function mutate(p){if(p)p.updated=now();dirty=true;persist();syncText('Saving…');clearTimeout(timer);timer=setTimeout(sync,350)}
function prefs(){let p=state.prefs;document.documentElement.style.fontSize=(p.font||100)*.16+'px';document.body.classList.toggle('dark',!!p.dark);document.body.classList.toggle('mocha',!!p.dark&&p.darkPalette==='mocha');let c=colors[p.accent]||colors.Lavender;document.documentElement.style.setProperty('--accent',c[0]);document.documentElement.style.setProperty('--soft',p.dark?'#393653':c[1])}
async function pull(){const {data,error}=await api.from('project_snapshots').select('revision,state').eq('user_id',user.id).maybeSingle();if(error)throw error;return data}
function adopt(row){state=row?.state||empty();rev=Number(row?.revision||0);dirty=false;conflict=false;remote=null;persist();prefs();if(pid&&!curr()){pid=null;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0}if(tid&&(!curr()||!findTask(curr(),tid)))tid=null;render()}
async function sync(){if(!user||!started||saving||conflict)return;if(!dirty){await refresh();return}saving=true;const snapshot=structuredClone(state), oldRev=rev, uid=user.id;try{let result=oldRev?await api.from('project_snapshots').update({state:snapshot,revision:oldRev+1,updated_at:now()}).eq('user_id',uid).eq('revision',oldRev).select('revision').maybeSingle():await api.from('project_snapshots').insert({user_id:uid,state:snapshot,revision:1}).select('revision').single();if(!user||user.id!==uid)return;if(result.error&&result.error.code!=='23505')throw result.error;if(!result.data){remote=await pull();conflict=true;syncText('Sync conflict · local changes retained');render();return}rev=Number(result.data.revision);dirty=JSON.stringify(snapshot)!==JSON.stringify(state);persist();syncText(dirty?'Saving…':'Synced');}catch(e){syncText('Offline / sync failed · retry');message='Sync failed. Your local draft is retained. '+(e.message||'');}finally{saving=false;if(dirty&&!conflict&&JSON.stringify(snapshot)!==JSON.stringify(state))timer=setTimeout(sync,350)}}
async function refresh(){if(!started||!user||dirty||saving||conflict||dlg.open||editDepth)return;try{let row=await pull();if(!dirty&&Number(row?.revision||0)>rev)adopt(row);syncText('Synced')}catch(e){syncText('Offline · saved local copy')}}
async function start(session){if(!session){login();return}if(user?.id!==session.user.id)clearPhotoCache();user=session.user;let local;try{local=JSON.parse(localStorage.getItem(cacheKey())||'null')}catch{}if(local){state=local.state;rev=local.rev;dirty=local.dirty}try{let row=await pull();started=true;if(dirty){if(Number(row?.revision||0)!==rev){conflict=true;remote=row}else{sync()}}else adopt(row);syncText(conflict?'Sync conflict':dirty?'Saving…':'Synced')}catch(e){if(!local){app.innerHTML='<div class="card notice">Could not load cloud data. No changes will be made.<button data-action="retry-load">Retry</button></div>';return}started=true;syncText('Offline · local copy')}prefs();render()}
function login(error=''){clearPhotoCache();document.body.classList.remove('in-workspace');user=null;started=false;nav.hidden=true;syncText('');app.innerHTML='<section class="login"><div class="hero"><div><h1>Make things happen.</h1><p>Plan, organize and move your projects forward.</p></div></div><div class="card"><h2>Sign in</h2><p class="muted">Use your existing WBB account.</p><form id="login"><div class="field"><label for="email">Email</label><input id="email" type="email" required autocomplete="email"></div><div class="field"><label for="password">Password</label><input id="password" required type="password" autocomplete="current-password"></div><button class="primary" type="submit">Sign in</button><p class="notice">'+esc(error)+'</p></form></div></section>';$('#login').onsubmit=async e=>{e.preventDefault();let b=e.target.querySelector('button');b.disabled=true;b.textContent='Signing in…';try{if(!api)throw Error('Connection library unavailable. Try again online.');let {data,error}=await api.auth.signInWithPassword({email:$('#email').value,password:$('#password').value});if(error)throw error;await start(data.session)}catch(e){login(e.message)}}}
const btn=(label,action,cls='',attrs='')=>'<button type="button" class="'+cls+'" data-action="'+action+'" '+attrs+'>'+label+'</button>', progress=c=>'<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" '+(c.pct===null?'aria-label="Not measured"':'aria-valuenow="'+c.pct+'"')+'><span style="width:'+ (c.pct||0)+'%"></span></div><div class="progress-label">'+(c.pct===null?'Not measured yet':c.pct+'% · '+c.done+'/'+c.total+' tasks')+'</div>', tag=p=>'<span class="marker '+(p.status==='Completed'?'completed':'')+'">'+esc(p.status)+'</span>', dateLabel=(due,done=false)=>due?'<span class="date '+(!done&&due<today()?'overdue':'')+'">'+(!done&&due<today()?'Overdue · ':'Due · ')+esc(due)+'</span>':'';
function card(p){
 const c=counts(allTasks(p));
 return '<article class="card project portfolio-card" data-action="open" data-id="'+p.id+'" tabindex="0" role="button" aria-label="Open '+esc(p.name)+'">'+(p.coverPhoto?'<div class="portfolio-cover">'+photoMarkup(p.coverPhoto,'Project cover')+'</div>':'')+'<div class="row">'+tag(p)+'<span class="card-arrow" aria-hidden="true">↗</span></div><h2>'+esc(p.name)+'</h2><div class="portfolio-progress"><div class="row"><span class="muted">Progress</span><strong>'+(c.pct===null?'—':c.pct+'%')+'</strong></div>'+progress(c).split('<div class="progress-label">')[0]+'</div></article>'
}
function schedule(){let rows=[];for(let p of state.projects){if(p.status==='Completed')continue;if(p.due)rows.push({p:p.id,name:p.name,type:'Project',due:p.due});for(let ph of p.phases){if(ph.due&&counts(ph.tasks).pct!==100)rows.push({p:p.id,name:ph.name,type:p.name+' · Phase',due:ph.due});}for(let t of leaves(allTasks(p)))if(t.due&&!t.done)rows.push({p:p.id,name:t.name,type:p.name+' · Task',due:t.due})}return rows.sort((a,b)=>a.due.localeCompare(b.due))}
function listSchedule(rows){return rows.length?rows.map(x=>'<div class="schedule" data-action="open" data-id="'+x.p+'" role="button" tabindex="0"><div><b>'+esc(x.name)+'</b><div class="date">'+esc(x.type)+'</div></div>'+dateLabel(x.due)+'</div>').join(''):'<p class="muted">Nothing scheduled.</p>'}

function options(a,selected){return a.map(v=>'<option '+(v===selected?'selected':'')+' value="'+esc(v)+'">'+esc(v||'All')+'</option>').join('')}
function projects(){
 let ps=state.projects.filter(p=>!search||p.name.toLowerCase().includes(search.toLowerCase()));
 return '<section class="projects-heading"><h1>Make things happen.</h1><div class="row"><h2>Projects</h2>'+btn('+ New project','new-project','')+'</div></section><div class="project-search"><label class="sr" for="search">Search projects</label><input id="search" type="search" placeholder="Search projects" value="'+esc(search)+'"></div><div class="grid portfolio-grid">'+(ps.length?ps.map(card).join(''):'<div class="card empty">'+(search?'No matching projects.':'Your first project starts with a name.')+'</div>')+'</div>';
}
function progressPage(){return '<h1>Your progress</h1><div class="card"><h2>All actionable tasks</h2>'+progress(counts(state.projects.flatMap(allTasks)))+'</div><div class="section"><h2>Project progress</h2>'+state.projects.map(p=>'<div class="card project" data-action="open" data-id="'+p.id+'" tabindex="0" role="button"><div class="row"><h3>'+esc(p.name)+'</h3>'+tag(p)+'</div>'+progress(counts(allTasks(p)))+'</div>').join('')+'</div><div class="section"><h2>Schedule</h2><div class="card">'+listSchedule(schedule())+'</div></div>'}
function field(label,key,value,type='text',extra=''){return '<div class="field"><label for="f-'+key+'">'+label+'</label>'+(type==='textarea'?'<textarea id="f-'+key+'" name="'+key+'" '+extra+'>'+esc(value)+'</textarea>':type==='select'?'<select id="f-'+key+'" name="'+key+'" '+extra+'>'+value+'</select>':'<input id="f-'+key+'" name="'+key+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>')+'</div>'}
function modal(title,fields,onSubmit,submit='Save'){dlg.innerHTML='<div class="row"><h2>'+esc(title)+'</h2>'+btn('✕','close-dialog','plain')+'</div><form id="modalform">'+fields+'<p class="notice" id="modalerr"></p><div class="row">'+btn('Cancel','close-dialog','plain')+'<button type="submit" class="primary">'+esc(submit)+'</button></div></form>';dlg.showModal();$('#modalform').onsubmit=async e=>{e.preventDefault();let b=e.target.querySelector('[type=submit]');b.disabled=true;try{await onSubmit(Object.fromEntries(new FormData(e.target)));dlg.close();render()}catch(e){$('#modalerr').textContent=e.message||String(e);b.disabled=false}}}
function editProject(p){modal(p?'Edit project':'New project',field('Project name','name',p?.name||'','text','required maxlength="180"')+(p?field('Status','status',options(statuses,p.status),'select')+field('Category','category',p.category,'text','list="categories"')+'<datalist id="categories">'+state.categories.map(x=>'<option value="'+esc(x)+'">').join('')+'</datalist>'+field('Start date','start',p.start,'date')+field('Target date','due',p.due,'date')+field('Description','description',p.description,'textarea'):''),f=>{let name=f.name.trim();if(!name)throw Error('Enter a project name.');if(p){Object.assign(p,f,{name,category:f.category.trim()});if(p.category&&!state.categories.includes(p.category))state.categories.push(p.category)}else{p=makeProject(name);state.projects.push(p);page='Projects';pid=p.id;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0;boardScroll=0}mutate(p)},p?'Save':'Create project')}



function ta(label,key,val){return field(label,key,val,'textarea')}
function planning(p){return '<div class="card"><div class="row"><h2>General plan</h2>'+btn('Edit','edit-plan')+'</div><p class="textblock">'+(esc(p.plan)||'<span class="muted">No planning notes yet.</span>')+'</p></div><div class="row section"><h2>Phases</h2>'+btn('+ Phase','new-phase','primary')+'</div>'+ (p.phases.length?p.phases.map(ph=>'<div class="card"><div class="row"><h3>'+esc(ph.name)+'</h3>'+btn('Edit','edit-phase','','data-id="'+ph.id+'"')+'</div>'+progress(counts(ph.tasks))+'<p>'+dateLabel(ph.due,counts(ph.tasks).pct===100)+'</p><p class="textblock">'+esc(ph.description)+'</p><details><summary>Planning notes & tasks</summary><p class="textblock">'+esc(ph.notes)+'</p>'+taskList(ph.tasks)+'<div class="row">'+btn('+ Task','new-task','primary','data-phase="'+ph.id+'"')+'</div></details><div class="row">'+btn('↑','move-phase','plain','data-id="'+ph.id+'" data-dir="-1" aria-label="Move phase up"')+btn('↓','move-phase','plain','data-id="'+ph.id+'" data-dir="1" aria-label="Move phase down"')+btn('Delete phase','delete-phase','danger','data-id="'+ph.id+'"')+'</div></div>').join(''):'<div class="card empty">Phases are optional.</div>')}
function taskList(tasks){return tasks.map(t=>'<div class="task"><div class="taskline"><input type="checkbox" aria-label="Complete '+esc(t.name)+'" data-action="toggle-task" data-id="'+t.id+'" '+(complete(t)?'checked':'')+'><div class="taskname"><b>'+esc(t.name)+'</b><div>'+dateLabel(t.due,complete(t))+'</div></div>'+btn('⋯','task-menu','plain','data-id="'+t.id+'" aria-label="Options for '+esc(t.name)+'"')+'</div>'+(t.description?'<p class="muted textblock">'+esc(t.description)+'</p>':'')+(t.subtasks.length?'<div class="subtasks">'+taskList(t.subtasks)+'</div>':'')+'</div>').join('')}

function findTask(p,tid){
 function walk(a,parent,phase){for(let t of a){if(t.id===tid)return {t,a,parent,phase};let x=walk(t.subtasks||[],t,phase);if(x)return x}}
 return walk(p.tasks,null,null)||p.phases.map(ph=>walk(ph.tasks,null,ph)).find(Boolean)
}
function editTask(t,arr,p,initial='todo',choosePhase=false){
 const starting=t?taskStatus(t):initial;
 const statusOpts=TASK_COLUMNS.map(([key,label])=>'<option value="'+key+'" '+(key===starting?'selected':'')+'>'+label+'</option>').join('');
 const phaseOpts='<option value="">Project task</option>'+p.phases.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
 const optional=(label,body)=>'<details style="margin:10px 0"><summary style="cursor:pointer;color:var(--accent);font-weight:600;padding:8px 0">+ '+label+'</summary>'+body+'</details>';
 const nameField=field('Task name','name',t?.name||'','text',t?'required':'required autofocus autocapitalize="sentences"');
 const dates=field('Start date','start',t?.start||'','date')+field('Target date','due',t?.due||'','date');
 const notes=ta('Description','description',t?.description||'')+ta('Notes','notes',t?.notes||'');
 const phaseField=choosePhase&&p.phases.length?field('Phase (optional)','phase',phaseOpts,'select'):'';
 modal(t?'Edit task':'New task',nameField+(t?field('Status','taskStatus',statusOpts,'select')+phaseField+notes+dates:optional('Dates',dates)+optional('Notes',notes)+(phaseField?optional('Phase',phaseField):'')),f=>{
   if(!f.name.trim())throw Error('Enter a task name.');
   let {taskStatus:next,phase,...fields}=f;
   if(t){if(next!==taskStatus(t)&&!setTaskStatus(t,next))throw Error('Status change cancelled.');Object.assign(t,fields,{name:f.name.trim(),updatedAt:now()})}
   else {const name=f.name.trim().replace(/^./u,c=>c.toUpperCase());const nt={...makeTask(name),...fields,name};setTaskStatus(nt,'todo');const dest=choosePhase&&phase?p.phases.find(x=>x.id===phase)?.tasks:arr;if(!dest)throw Error('Phase is no longer available.');dest.push(nt);const parent=findTask(p,nt.id)?.parent;if(parent)parent.updatedAt=now()}
   mutate(p);
 },t?'Save':'Add');if(!t)dlg.querySelector('[name=name]').focus();
}
function logs(p){return '<div class="row"><h2>Progress log</h2>'+btn('+ Entry','new-entry','primary','data-list="logs"')+'</div>'+entryList(p.logs,'logs')}
function entryList(a,key){return a.length?[...a].sort((x,y)=>y.date.localeCompare(x.date)).map(x=>'<div class="card"><div class="row"><small>'+esc(x.date)+'</small>'+btn('Edit','edit-entry','plain','data-list="'+key+'" data-id="'+x.id+'"')+'</div><p class="textblock">'+esc(x.text)+'</p>'+btn('Delete','delete-entry','danger','data-list="'+key+'" data-id="'+x.id+'"')+'</div>').join(''):'<div class="card empty">No entries yet.</div>'}
function resourceSection(p,key,label){return '<div class="card"><div class="row"><h2>'+label+'</h2></div><div class="row">'+btn('+ Link','new-link','','data-list="'+key+'"')+btn('+ Attachment','new-file','','data-list="'+key+'"')+'</div>'+ (p[key].length?p[key].map(r=>'<div class="schedule"><div><button class="plain" data-action="open-resource" data-list="'+key+'" data-id="'+r.id+'">'+esc(r.name)+'</button><div class="date">'+(r.path?'Private attachment':'External link')+'</div></div><div>'+btn('Rename','rename-resource','plain','data-list="'+key+'" data-id="'+r.id+'"')+btn('Delete','delete-resource','danger','data-list="'+key+'" data-id="'+r.id+'"')+'</div></div>').join(''):'<p class="muted">Nothing added.</p>')+'</div>'}
function statusSelect(t){
 return '<label class="sr" for="status-'+esc(t.id)+'">Status for '+esc(t.name)+'</label><select id="status-'+esc(t.id)+'" class="task-status" data-action="task-status" data-id="'+esc(t.id)+'">'+taskStatusOptions(t)+'</select>'
}
let taskSort='manual';
function taskStamp(t,mode){const parse=v=>{const n=Date.parse(v||'');return Number.isFinite(n)?n:0};const created=parse(t.createdAt);return mode==='createdAt'?created:Math.max(created,parse(t.updatedAt),...(t.subtasks||[]).map(x=>taskStamp(x,mode)))}
function sortedTasks(items,get=x=>x){if(taskSort==='manual')return items;if(['createdAt','updatedAt'].includes(taskSort))return items.map((item,index)=>({item,index})).sort((a,b)=>{const x=get(a.item),y=get(b.item);return taskStamp(y,taskSort)-taskStamp(x,taskSort)||b.index-a.index}).map(x=>x.item);return [...items].sort((a,b)=>(get(a)[taskSort]||'9999-99-99').localeCompare(get(b)[taskSort]||'9999-99-99'))}
function boardCard(t,phase){
 const c=counts([t]),sub=t.subtasks?.length;
 return '<article class="kanban-card"><button class="task-open" data-action="open-task" data-id="'+esc(t.id)+'"><span class="task-symbol" aria-hidden="true">'+(complete(t)?'✓':taskStatus(t)==='in-progress'?'◐':'○')+'</span><span class="task-title">'+esc(t.name)+'</span><span aria-hidden="true" class="task-chevron">›</span></button>'
 +(phase?'<div class="phase-label">'+esc(phase.name)+'</div>':'')
 +(sub?'<div class="task-subcount">'+c.done+'/'+c.total+' subtasks</div>':'')
 +'</article>'
}
function board(p){
 const items=sortedTasks(boardItems(p),x=>x.t);
 return '<div class="row board-title"><h2>Task board</h2>'+btn('+ Task','new-task','primary','data-choose-phase="1"')+'</div>'
 +'<label>Sort by <select aria-label="Sort tasks" data-action="sort-tasks">'+[['manual','Manual'],['start','Start date'],['due','Target date'],['updatedAt','Last edited'],['createdAt','Recently added']].map(([v,l])=>'<option value="'+v+'" '+(taskSort===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 +'<div class="board-jumps" aria-label="Jump to column">'+TASK_COLUMNS.map(([key,label])=>btn(label,'jump-column','jump '+key,'data-column="'+key+'"')).join('')+'</div>'
 +'<div class="kanban" id="kanban" aria-label="Task board">'+TASK_COLUMNS.map(([key,label])=>{
   const group=items.filter(({t})=>taskStatus(t)===key);
   return '<section class="kanban-column '+key+'" data-column="'+key+'"><div class="column-head"><h3>'+label+' <span class="column-count">'+group.length+'</span></h3>'+btn('+','new-task','column-add','aria-label="Add task to '+label+'" data-status="'+key+'" data-choose-phase="1"')+'</div><div class="column-cards">'+(group.length?group.map(({t,phase})=>boardCard(t,phase)).join(''):'<div class="column-empty">No tasks</div>')+'</div></section>'
 }).join('')+'</div>'
}
function projectMenu(p){
 dlg.innerHTML='<div class="row"><h2>Project options</h2>'+btn('✕','close-dialog','plain','aria-label="Close"')+'</div><div class="stack">'+btn('Project files','project-files')+btn('Move project up','move-project','', 'data-dir="-1"')+btn('Move project down','move-project','', 'data-dir="1"')+btn('Delete project','delete-project','danger')+'</div>';
 dlg.showModal()
}
function legacySection(label,body){return '<details class="legacy-section"><summary>'+label+'</summary><div class="legacy-body">'+body+'</div></details>'}
function taskDetails(p,q){
 const t=q.t,c=counts([t]);
 return '<div class="row task-back">'+btn(q.parent?'← Parent task':'← Task board','back-task','plain','data-id="'+esc(q.parent?.id||'')+'"')+btn('⋯','task-menu','plain','aria-label="Task options" data-id="'+esc(t.id)+'"')+'</div>'
 +'<div class="card task-detail"><div class="row"><span class="marker task-badge '+taskStatus(t)+'">'+statusName(t)+'</span>'+btn('Edit','edit-task','', 'data-id="'+esc(t.id)+'"')+'</div><h1>'+esc(t.name)+'</h1>'
 +(q.phase?'<p class="phase-label">'+esc(q.phase.name)+'</p>':'')+statusSelect(t)
 +(t.description?'<div class="detail-field"><h3>Description</h3><p class="textblock">'+esc(t.description)+'</p></div>':'')
 +(t.notes?'<div class="detail-field"><h3>Notes</h3><p class="textblock">'+esc(t.notes)+'</p></div>':'')
 +((t.start||t.due)?'<div class="detail-field"><h3>Dates</h3>'+(t.start?'<p class="date">Start · '+esc(t.start)+'</p>':'')+(t.due?'<p>'+dateLabel(t.due,complete(t))+'</p>':'')+'</div>':'')
 +(t.subtasks.length?progress(c):'')+'</div>'
 +'<div class="row section"><h2>Tasks</h2>'+btn('+','new-subtask','primary','data-id="'+esc(t.id)+'" aria-label="Add task"')+'</div>'
 +(t.subtasks.length?'<div class="subtask-grid">'+sortedTasks(t.subtasks).map(x=>boardCard(x,null)).join('')+'</div>':'')
}
const WORKSPACE_TABS=[['Overview','▤'],['Tasks','✓'],['Time','▥'],['Progress','◔']];
const photoCache=new Map();
function photoList(p){return Array.isArray(p.photos)?p.photos:[]}
function photoById(p,key){return key==='cover'?p.coverPhoto:photoList(p).find(x=>x.id===key)}
function photoMarkup(photo,label='Project photo'){
 if(!photo?.path)return '<div class="photo-placeholder"><span aria-hidden="true">▧</span><span>No cover photo</span></div>';
 return '<div class="photo-frame"><img data-private-photo="'+esc(photo.path)+'" alt="'+esc(label)+'" decoding="async"><span class="photo-load">Loading photo…</span></div>';
}
function clearPhotoCache(){for(const entry of photoCache.values())if(entry.url)URL.revokeObjectURL(entry.url);photoCache.clear()}
function prunePhotos(){
 const paths=new Set(state.projects.flatMap(p=>[p.coverPhoto,...photoList(p)].filter(Boolean).map(x=>x.path)));
 for(const [path,entry] of photoCache)if(!paths.has(path)){if(entry.url)URL.revokeObjectURL(entry.url);photoCache.delete(path)}
}
async function privatePhoto(path){
 const uid=user?.id;if(!uid||!path.startsWith(uid+'/'))throw Error('Photo unavailable for this account.');
 let entry=photoCache.get(path);
 if(!entry){
  entry={url:null};photoCache.set(path,entry);
  entry.promise=(async()=>{const {data,error}=await api.storage.from(BUCKET).download(path);if(error)throw error;if(!data)throw Error('Photo unavailable');
   if(user?.id!==uid||photoCache.get(path)!==entry)throw Error('Photo request ended.');
   entry.url=URL.createObjectURL(data);return entry.url;
  })().catch(err=>{if(photoCache.get(path)===entry)photoCache.delete(path);throw err});
 }
 return entry.promise;
}
function hydratePhotos(root=document){
 for(const img of root.querySelectorAll('img[data-private-photo]')){
  const path=img.dataset.privatePhoto;const status=img.nextElementSibling;
  if(img.dataset.loading)continue;img.dataset.loading='1';
  privatePhoto(path).then(url=>{if(!img.isConnected)return;img.onload=()=>{status.hidden=true;img.classList.add('loaded')};img.onerror=()=>{status.hidden=false;status.textContent='Photo unavailable'};img.src=url}).catch(()=>{if(img.isConnected){status.hidden=false;status.textContent='Photo unavailable · retry online'}})
 }
}
async function compressPhoto(file){
 if(!file||file.size>35*1024*1024)throw Error('Choose a photo under 35 MB.');
 if(file.type==='image/svg+xml'||(file.type&&!file.type.startsWith('image/')))throw Error('Choose a JPEG, PNG, WebP or browser-supported photo.');
 const source=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('This photo format cannot be opened. Try JPEG or PNG.'));img.src=source});
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)throw Error('Invalid image.');
  let scale=Math.min(1,1600/Math.max(w,h)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image compression unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let blob;
  for(const quality of [.84,.70,.55,.40]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=2*1024*1024)break}
  if(!blob||blob.size>2*1024*1024)throw Error('Photo could not be compressed. Choose a smaller image.');
  return {blob,width:canvas.width,height:canvas.height};
 }finally{URL.revokeObjectURL(source)}
}
function photoModal(p,key){
 const existing=photoById(p,key),cover=key==='cover',adding=key==='new';
 modal(cover?(existing?'Replace cover':'Add cover'):existing?'Replace photo':'Add photos',
 '<div class="field"><label for="photo-upload">'+(adding?'Choose photos':'Choose photo')+'</label><input id="photo-upload" type="file" accept="image/*" '+(adding?'multiple ':'')+'required></div><p class="muted">Photos are compressed before private upload.</p>',async()=>{
  const uid=user?.id,files=[...$('#photo-upload').files];if(!uid||!files.length||files.length>10)throw Error('Choose 1–10 photos.');
  const uploads=[];
  for(const file of files){
   const {blob,width,height}=await compressPhoto(file);
   const photoId=id(),path=uid+'/photos/'+photoId+'.jpg';
   const {error}=await api.storage.from(BUCKET).upload(path,blob,{upsert:false,contentType:'image/jpeg',cacheControl:'0'});if(error)throw error;
   uploads.push({id:photoId,name:file.name,path,width,height,created:now()});
  }
  if(user?.id!==uid||curr()!==p)throw Error('Project changed. Reopen the project and try again.');
  if(cover)p.coverPhoto=uploads[0];
  else if(existing){const index=photoList(p).indexOf(existing);if(index<0)throw Error('Photo no longer exists.');p.photos[index]=uploads[0]}
  else p.photos=[...photoList(p),...uploads];
  mutate(p);
 },'Upload');
}
function photoViewer(p,key){
 const photo=photoById(p,key);if(!photo)return;
 dlg.innerHTML='<div class="row"><h2>'+esc(key==='cover'?'Project cover':photo.name||'Project photo')+'</h2>'+btn('✕','close-dialog','plain','aria-label="Close photo"')+'</div><div class="photo-view">'+photoMarkup(photo,'Enlarged project photo')+'</div>';
 dlg.showModal();hydratePhotos(dlg)
}
function photoControls(p,key){
 const photo=photoById(p,key),cover=key==='cover';
 return '<div class="photo-actions">'+btn(photo?'Replace':cover?'Add cover':'+ Photo','photo-upload','plain','data-photo="'+esc(key)+'" aria-label="'+(photo?'Replace '+(cover?'cover':'photo'):'Add cover')+'"')+(photo?btn('Remove','photo-remove','danger','data-photo="'+esc(key)+'" aria-label="Remove '+(cover?'cover':'photo')+'"'):'')+'</div>'
}
function workspaceTitle(p){
 return '<div class="row workspace-title"><div><h1>'+esc(p.name)+'</h1>'+tag(p)+'</div><div class="workspace-actions">'+btn('Edit','edit-project','plain')+btn('⋯','project-menu','plain','aria-label="Project options"')+'</div></div>';
}
function percent(c){return c.pct===null?'—':c.pct+'%'}
function progressSummary(p){
 const c=counts(allTasks(p)),le=leaves(allTasks(p)),doing=le.filter(t=>taskStatus(t)==='in-progress').length;
 return '<section class="card overview-progress"><div class="row"><h2>Project progress</h2><strong class="big-percent">'+percent(c)+'</strong></div>'+progress(c).split('<div class="progress-label">')[0]+'<div class="project-stats">'+[['Tasks',c.total,''],['Completed',c.done,'done'],['In Progress',doing,'doing'],['To Do',c.total-c.done-doing,'todo']].map(([label,n,cls])=>'<div class="metric '+cls+'"><span>'+label+'</span><b>'+n+'</b></div>').join('')+'</div></section>';
}
function phaseProgress(p){
 return p.phases.length?p.phases.map(ph=>{const c=counts(ph.tasks);return '<div class="phase-progress-row"><div class="row"><b>'+esc(ph.name)+'</b><strong>'+percent(c)+'</strong></div>'+progress(c).split('<div class="progress-label">')[0]+'</div>'}).join(''):'<p class="muted">No phases yet.</p>';
}
function recentTasks(p){
 const items=boardItems(p).sort((a,b)=>(a.t.due||'9999').localeCompare(b.t.due||'9999')).filter(({t})=>!complete(t)).slice(0,4);
 return items.length?items.map(({t})=>'<button class="recent-task" data-action="open-task" data-id="'+esc(t.id)+'"><span class="recent-icon" aria-hidden="true">'+(taskStatus(t)==='in-progress'?'◐':'○')+'</span><span>'+esc(t.name)+'</span><span aria-hidden="true">›</span></button>').join(''):'<p class="muted">No open tasks.</p>';
}
function overview(p){
 return '<div class="overview-top"><section class="card overview-cover"><div '+(p.coverPhoto?'role="button" tabindex="0" data-action="photo-view" data-photo="cover" aria-label="View cover"':'')+'>'+photoMarkup(p.coverPhoto,'Project cover')+'</div>'+photoControls(p,'cover')+'</section>'+progressSummary(p)+'</div>'
 +'<div class="overview-middle"><section class="card"><div class="row"><h2>Phase progress</h2>'+btn('+ Phase','new-phase','plain')+'</div>'+phaseProgress(p)+'</section><section class="card"><div class="row"><h2>Recent tasks</h2>'+btn('View all','workspace-tab','plain','data-tab="Tasks"')+'</div>'+recentTasks(p)+'</section></div>'
 +'<section class="card overview-notes"><div class="row"><h2>Overview & notes</h2>'+btn(notesEditing?'Done':'Edit notes','toggle-notes','plain')+'</div>'+(p.description?'<p class="textblock project-desc">'+esc(p.description)+'</p>':'<p class="muted">Add a description in Edit project.</p>')+(notesEditing?'<label class="sr" for="plan-inline">Planning notes</label><textarea id="plan-inline" placeholder="Write your project notes…" aria-label="Planning notes">'+esc(p.plan||'')+'</textarea><small>Changes are saved automatically.</small>':'<p class="textblock">'+(p.plan?esc(p.plan):'<span class="muted">No notes yet.</span>')+'</p>')+'</section>'
 +'<section class="card"><div class="row"><h2>Project photos</h2>'+btn('+ Photos','photo-upload','plain','data-photo="new"')+'</div>'+(photoList(p).length?'<div class="photo-grid">'+photoList(p).map(photo=>'<article class="photo-tile"><button class="photo-thumb" data-action="photo-view" data-photo="'+esc(photo.id)+'" aria-label="View '+esc(photo.name||'photo')+'">'+photoMarkup(photo,photo.name||'Project photo')+'</button>'+photoControls(p,photo.id)+'</article>').join('')+'</div>':'<p class="muted">No additional photos.</p>')+'</section>'
 
 +legacySection('Phase planning & management',planning(p))+legacySection('Review & takeaways','<div class="row"><h2>Review & takeaways</h2>'+btn('+ Review','new-entry','primary','data-list="reviews"')+'</div>'+entryList(p.reviews,'reviews'));
}
function projectProgress(p){
 const c=counts(allTasks(p));
 const dates=(x)=>'<span class="date">'+esc(x.start||'Not set')+' → '+esc(x.due||'Not set')+'</span>';
 return progressSummary(p)+'<section class="card"><h2>Phase progress</h2>'+phaseProgress(p)+'</section><section class="card"><h2>Project & phase schedule</h2><div class="schedule"><div><b>'+esc(p.name)+'</b><div class="date">Start → Target</div></div>'+dates(p)+'</div>'+p.phases.map(ph=>'<div class="schedule"><b>'+esc(ph.name)+'</b>'+dates(ph)+'</div>').join('')+'</section><section class="card"><h2>Task completion</h2>'+progress(c)+boardItems(p).map(({t,phase})=>'<div class="schedule"><div><b>'+esc(t.name)+'</b><div class="date">'+esc(phase?.name||'Project task')+'</div></div><span class="marker task-badge '+taskStatus(t)+'">'+statusName(t)+'</span></div>').join('')+'</section>'+legacySection('Progress log',logs(p));
}
let timeScale='week';
function timeline(p){
 const day=86400000, parse=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?Date.parse(v+'T00:00:00Z'):NaN;
 const rows=[];function walk(tasks,depth){for(const t of tasks){rows.push({t,depth,a:parse(t.start),b:parse(t.due)});walk(t.subtasks||[],depth+1)}}walk(allTasks(p),0);
 const dated=rows.filter(x=>Number.isFinite(x.a)&&Number.isFinite(x.b)&&x.b>=x.a).sort((a,b)=>a.a-b.a);
 const missing=rows.filter(x=>!dated.includes(x));
 const controls='<label>Scale <select aria-label="Time scale" data-action="time-scale">'+[['day','Day'],['week','Week'],['month','Month']].map(([v,l])=>'<option value="'+v+'" '+(v===timeScale?'selected':'')+'>'+l+'</option>').join('')+'</select></label>';
 const name=x=>btn(esc(x.t.name),'open-task','plain','data-id="'+esc(x.t.id)+'" style="text-align:left;white-space:normal;overflow-wrap:anywhere;padding-left:'+Math.min(x.depth,4)*8+'px"');
 let chart='';
 if(dated.length){
 const start=Math.min(...dated.map(x=>x.a)),end=Math.max(...dated.map(x=>x.b))+day,span=(end-start)/day;
 const step=timeScale==='day'?1:timeScale==='week'?7:30;
 const width=Math.max(300,Math.min(12000,Math.ceil(span/step)*76));
 const ticks=[];const stride=Math.max(step,Math.ceil(span/160/step)*step);
 for(let d=0;d<span;d+=stride){const date=new Date(start+d*day);ticks.push('<span style="position:absolute;left:'+100*d/span+'%;font-size:.75rem;white-space:nowrap">'+date.toISOString().slice(0,10)+'</span>')}
 chart='<div style="overflow-x:auto;max-width:100%;margin-top:12px"><div style="display:grid;grid-template-columns:150px '+width+'px;min-width:'+ (150+width)+'px;align-items:center;gap:0"><b>Task</b><div style="position:relative;height:30px">'+ticks.join('')+'</div>'+dated.map(x=>'<div style="position:sticky;left:0;background:var(--card);z-index:1">'+name(x)+'</div><div style="position:relative;height:48px;border-bottom:1px solid var(--line)"><div class="timeline-bar" title="'+esc(x.t.start+' – '+x.t.due)+'" style="position:absolute;top:8px;height:28px;border-radius:6px;background:var(--accent);left:'+100*(x.a-start)/day/span+'%;width:'+100*(x.b-x.a+day)/day/span+'%;min-width:2px"></div></div>').join('')+'</div></div>';
 }else chart='<p class="muted">Add start and target dates to see the timeline.</p>';
 return '<div class="card"><div class="row"><h2>Project Timeline</h2>'+controls+'</div>'+chart+'</div>'+(missing.length?'<div class="card"><h2>Unscheduled</h2>'+missing.map(x=>'<div>'+name(x)+'</div>').join('')+'</div>':'');
}
function workspace(p){
 let content;
 if(activeTab==='Tasks'&&tid){const q=findTask(p,tid);if(q)content=taskDetails(p,q);else tid=null}
 if(projectFiles)content=btn('← Overview','close-project-files','plain')+resourceSection(p,'resources','Reference materials')+resourceSection(p,'deliverables','Deliverables');
 if(!content)content=activeTab==='Overview'?overview(p):activeTab==='Progress'?projectProgress(p):activeTab==='Time'?timeline(p):'<div class="task-board-progress">'+progress(counts(allTasks(p)))+'</div>'+board(p);
 return '<div class="classic-workspace"><aside class="workspace-sidebar">'+btn('← My Projects','back','sidebar-back')+'<div class="workspace-toc" role="navigation" aria-label="Project navigation">'+WORKSPACE_TABS.map(([label,icon])=>btn('<span aria-hidden="true">'+icon+'</span><span>'+label+'</span>','workspace-tab','sidebar-item '+(label===activeTab?'active':''),'data-tab="'+label+'" '+(label===activeTab?'aria-current="page"':''))).join('')+'</div></aside><div class="workspace-content">'+(activeTab==='Tasks'&&tid?'':workspaceTitle(p))+content+'</div></div>';
}
function settings(){return '<h1>Settings</h1><div class="card"><h2>Appearance</h2><div class="field"><label>Font size · '+state.prefs.font+'%</label><input id="font" type="range" min="85" max="180" step="5" value="'+state.prefs.font+'"></div><div class="field"><label>Accent color</label><select id="accent">'+options(Object.keys(colors),state.prefs.accent)+'</select></div><div class="field"><label for="dark">Display mode</label><select id="dark">'+options(['Light','Midnight Blue','Mocha Brown'],state.prefs.dark?(state.prefs.darkPalette==='mocha'?'Mocha Brown':'Midnight Blue'):'Light')+'</select></div></div><div class="card"><div class="row"><h2>Categories</h2>'+btn('+ Category','add-category')+'</div>'+state.categories.map(c=>'<div class="schedule"><b>'+esc(c)+'</b>'+btn('Rename','rename-category','plain','data-name="'+esc(c)+'"')+btn('Remove','remove-category','danger','data-name="'+esc(c)+'"')+'</div>').join('')+'</div><div class="card"><h2>Account & data</h2><p class="muted">'+esc(user?.email||'')+'</p><div class="row">'+btn('Sync now','sync')+btn('Export JSON','export')+btn('Sign out','logout','danger')+'</div></div>'}
function render(){
 if(!started)return;
 // Keep the board's horizontal position, and the opened legacy sections, on rerenders.
 const oldBoard=$('#kanban');if(oldBoard)boardScroll=oldBoard.scrollLeft;
 const opened=[...document.querySelectorAll('.legacy-section[open]')].map(x=>x.querySelector('summary').textContent);
 prefs();
 nav.innerHTML=[['Projects','▤'],['Progress','◒'],['Settings','⚙']].map(([p,i])=>btn('<b>'+i+'</b>'+p,'nav',page===p?'active':'','data-page="'+p+'"')).join('');
 let p=curr();nav.hidden=false;document.body.classList.toggle('in-workspace',!!p);
 app.innerHTML=(conflict?'<div class="card notice"><b>Another device has newer changes.</b><p>Your local draft is preserved. Export before choosing the cloud version.</p>'+btn('Export local draft','export')+btn('Use cloud version','resolve-conflict','danger')+'</div>':'')+(p?workspace(p):({Projects:projects,Progress:progressPage,Settings:settings}[page]||projects)())+'<footer><span style="opacity:0;pointer-events:none;user-select:none" aria-hidden="true">v'+VERSION+'</span>'+btn('Check update','update')+'</footer>';
 if($('#kanban'))$('#kanban').scrollLeft=boardScroll;
 prunePhotos();hydratePhotos(app);
 if($('#plan-inline')){const el=$('#plan-inline');const resize=()=>{el.style.height='auto';el.style.height=el.scrollHeight+'px'};resize();el.oninput=()=>{p.plan=el.value;resize();mutate(p)}}
 for(const section of document.querySelectorAll('.legacy-section'))if(opened.includes(section.querySelector('summary').textContent))section.open=true;
 if($('#search'))$('#search').oninput=e=>{search=e.target.value;let pos=e.target.selectionStart;render();$('#search').focus();try{$('#search').setSelectionRange(pos,pos)}catch{}};
 if($('#font')){$('#font').oninput=e=>{state.prefs.font=+e.target.value;prefs();e.target.previousElementSibling.textContent='Font size · '+state.prefs.font+'%';mutate()};$('#accent').onchange=e=>{state.prefs.accent=e.target.value;mutate();prefs()};$('#dark').onchange=e=>{state.prefs.dark=e.target.value!=='Light';state.prefs.darkPalette=e.target.value==='Mocha Brown'?'mocha':'blue';mutate();prefs()}}
}
function move(a,item,dir){let i=a.indexOf(item),j=i+Number(dir);if(i>=0&&j>=0&&j<a.length)[a[i],a[j]]=[a[j],a[i]]}
function remove(a,item){let i=a.indexOf(item);if(i>=0)a.splice(i,1)}
const validLink=s=>{let u=new URL(s);if(!['https:','http:'].includes(u.protocol))throw Error('Use an HTTP or HTTPS link.');return u.href};
async function fileModal(p,key){modal('Add attachment',field('Display name','name','','text')+'<div class="field"><label for="upload">File (max 50 MB)</label><input id="upload" type="file" required></div>',async f=>{let file=$('#upload').files[0];if(!file||file.size>50*1024*1024)throw Error('Choose a file under 50 MB.');let path=user.id+'/'+id()+'/'+file.name.replace(/[\/\\]/g,'_');let {error}=await api.storage.from(BUCKET).upload(path,file,{upsert:false});if(error)throw error;p[key].push({id:id(),name:f.name.trim()||file.name,path});mutate(p)})}
async function checkUpdate(){
 try{
  if(dirty)await sync();if(dirty||saving||conflict)throw Error('Resolve pending sync before updating.');
  const r=await fetch('./release.json?verify='+Date.now(),{cache:'no-store'});
  if(!r.ok)throw Error('Release metadata unavailable. Try again online.');
  const v=await r.json();
  if(!/^[0-9a-f]{40}$/.test(v.source_commit||'')||typeof v.version!=='string')throw Error('Release metadata incomplete.');
  const reg=await navigator.serviceWorker?.getRegistration();
  if(reg)await reg.update().catch(()=>{});
  if(v.version===VERSION&&v.source_commit===SOURCE_COMMIT){alert('You are up to date.');return}
  const url=new URL(location.href);url.searchParams.set('v',v.source_commit.slice(0,12));url.searchParams.set('refresh',Date.now());
  location.replace(url.href);
 }catch(e){alert(e.message)}
}

document.addEventListener('click',async e=>{let el=e.target.closest('[data-action]');if(!el||el.type==='checkbox'||el.tagName==='SELECT')return;let a=el.dataset.action,d=el.dataset,p=curr(),ph=p?.phases.find(x=>x.id===d.id),q=p&&findTask(p,d.id),list=p?.[d.list],item=list?.find(x=>x.id===d.id);try{switch(a){
case 'nav':page=d.page;pid=null;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0;boardScroll=0;render();scrollTo(0,0);break;
case 'open':pid=d.id;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0;boardScroll=0;page='Projects';render();if($('#kanban'))$('#kanban').scrollLeft=0;scrollTo(0,0);break;
case 'back':pid=null;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0;boardScroll=0;page='Projects';render();scrollTo(0,0);break;
case 'project-menu':projectMenu(p);break;
case 'project-files':dlg.close();projectFiles=true;activeTab='Overview';tid=null;notesEditing=false;editDepth=0;render();scrollTo(0,0);break;
case 'close-project-files':projectFiles=false;render();scrollTo(0,0);break;
case 'workspace-tab':if(!WORKSPACE_TABS.some(([x])=>x===d.tab))break;activeTab=d.tab;projectFiles=false;tid=null;notesEditing=false;editDepth=0;render();scrollTo(0,0);break;
case 'toggle-notes':notesEditing=!notesEditing;editDepth=notesEditing?1:0;render();if(notesEditing)$('#plan-inline')?.focus();break;
case 'photo-upload':photoModal(p,d.photo);break;
case 'photo-view':photoViewer(p,d.photo);break;
case 'photo-remove':{const photo=photoById(p,d.photo);if(photo&&confirm('Remove this photo from the project?')){if(d.photo==='cover')delete p.coverPhoto;else remove(p.photos,photo);mutate(p);render()}break;}

case 'open-task':tid=d.id;activeTab='Tasks';projectFiles=false;notesEditing=false;editDepth=0;render();scrollTo(0,0);break;
case 'back-task':tid=d.id||null;render();scrollTo(0,0);break;
case 'jump-column':{const col=[...$('#kanban').querySelectorAll('.kanban-column')].find(x=>x.dataset.column===d.column);if(col)$('#kanban').scrollTo({left:col.getBoundingClientRect().left-$('#kanban').getBoundingClientRect().left+$('#kanban').scrollLeft,behavior:'smooth'});break;}
case 'new-project':editProject();break;case 'edit-project':editProject(p);break;
case 'close-dialog':if(!dlg.querySelector('[type=submit]:disabled'))dlg.close();break;
case 'move-project':move(state.projects,p,d.dir);mutate(p);if(dlg.open)dlg.close();render();break;
case 'delete-project':if(confirm('Delete this project and all its entries?')){remove(state.projects,p);pid=null;tid=null;notesEditing=false;editDepth=0;if(dlg.open)dlg.close();mutate();render()}break;
case 'edit-plan':modal('General plan',ta('Planning notes','plan',p.plan),f=>{p.plan=f.plan;mutate(p)});break;
case 'new-phase':case 'edit-phase':modal(ph?'Edit phase':'New phase',field('Phase name','name',ph?.name||'','text','required')+ta('Description','description',ph?.description||'')+ta('Planning notes','notes',ph?.notes||'')+field('Start date','start',ph?.start||'','date')+field('Target date','due',ph?.due||'','date'),f=>{if(!f.name.trim())throw Error('Enter a phase name');if(ph)Object.assign(ph,f);else p.phases.push({id:id(),tasks:[],...f});mutate(p)});break;
case 'move-phase':move(p.phases,ph,d.dir);mutate(p);render();break;
case 'delete-phase':if(confirm('Delete phase and all its tasks?')){remove(p.phases,ph);mutate(p);render()}break;
case 'new-task':editTask(null,d.phase?p.phases.find(x=>x.id===d.phase).tasks:p.tasks,p,d.status||'todo',!!d.choosePhase);break;
case 'task-menu':dlg.innerHTML='<div class="row"><h2>'+esc(q.t.name)+'</h2>'+btn('✕','close-dialog','plain')+'</div><div class="stack">'+btn('Edit task','edit-task','','data-id="'+q.t.id+'"')+btn('+','new-subtask','','data-id="'+q.t.id+'" aria-label="Add task"')+btn('Move up','move-task','','data-id="'+q.t.id+'" data-dir="-1"')+btn('Move down','move-task','','data-id="'+q.t.id+'" data-dir="1"')+btn('Delete task','delete-task','danger','data-id="'+q.t.id+'"')+'</div>';dlg.showModal();break;
case 'edit-task':if(dlg.open)dlg.close();editTask(q.t,q.a,p);break;
case 'new-subtask':if(dlg.open)dlg.close();editTask(null,q.t.subtasks,p);break;
case 'move-task':{const i=q.a.indexOf(q.t),dir=Number(d.dir);let j=i+dir;if(!q.parent){while(j>=0&&j<q.a.length&&taskStatus(q.a[j])!==taskStatus(q.t))j+=dir}if(j>=0&&j<q.a.length){[q.a[i],q.a[j]]=[q.a[j],q.a[i]];mutate(p)}if(dlg.open)dlg.close();render();break;}
case 'delete-task':if(confirm('Delete this task and its subtasks?')){remove(q.a,q.t);if(q.parent)q.parent.updatedAt=now();if(tid===q.t.id)tid=q.parent?.id||null;mutate(p);if(dlg.open)dlg.close();render()}break;
case 'new-entry':case 'edit-entry':modal(d.list==='reviews'?'Review & takeaways':'Progress log',field('Date','date',item?.date||today(),'date','required')+field('Notes','text',item?.text||'','textarea','required'),f=>{if(item)Object.assign(item,f);else list.push({id:id(),...f});mutate(p)});break;
case 'delete-entry':if(confirm('Delete this entry?')){remove(list,item);mutate(p);render()}break;
case 'new-link':modal('Add link',field('Name','name','','text','required')+field('URL','url','','url','required'),f=>{list.push({id:id(),name:f.name,url:validLink(f.url)});mutate(p)});break;
case 'new-file':await fileModal(p,d.list);break;
case 'rename-resource':modal('Rename',field('Name','name',item.name,'text','required'),f=>{item.name=f.name;mutate(p)});break;
case 'open-resource':if(item.path){let {data,error}=await api.storage.from(BUCKET).createSignedUrl(item.path,60);if(error)throw error;location.href=data.signedUrl}else window.open(validLink(item.url),'_blank','noopener,noreferrer');break;
case 'delete-resource':if(confirm('Remove this resource from the project?')){remove(list,item);mutate(p);render()}break;
case 'add-category':case 'rename-category':modal('Category',field('Name','name',d.name||'','text','required'),f=>{let n=f.name.trim();if(!n||state.categories.includes(n))throw Error('Enter a unique category.');if(d.name){state.categories[state.categories.indexOf(d.name)]=n;state.projects.filter(x=>x.category===d.name).forEach(x=>{x.category=n;x.updated=now()})}else state.categories.push(n);mutate()});break;
case 'remove-category':if(confirm('Remove category? Projects will be kept.')){state.categories=state.categories.filter(x=>x!==d.name);state.projects.filter(x=>x.category===d.name).forEach(x=>x.category='');mutate();render()}break;
case 'sync':await sync();if(message)alert(message);break;
case 'export':{let b=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),u=window.URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='wbb-project-backup-'+today()+'.json';a.click();setTimeout(()=>window.URL.revokeObjectURL(u),1000);break}
case 'resolve-conflict':if(confirm('Use cloud version? Export your local draft first. This replaces only the local draft.')){adopt(await pull());syncText('Synced')}break;
case 'logout':if(dirty)await sync();if(dirty||saving||conflict)throw Error('Pending changes. Resolve sync before signing out.');await api.auth.signOut({scope:'local'});localStorage.removeItem(cacheKey());state=empty();pid=null;tid=null;activeTab='Overview';projectFiles=false;notesEditing=false;editDepth=0;boardScroll=0;page='Projects';login();break;
case 'retry-load':await start((await api.auth.getSession()).data.session);break;
case 'update':await checkUpdate();break;
}}catch(err){alert(err.message||String(err))}});
dlg.addEventListener('cancel',e=>{if(dlg.querySelector('[type=submit]:disabled'))e.preventDefault()});
document.addEventListener('change',e=>{
 const el=e.target,a=el.dataset.action;if(a==='time-scale'){timeScale=el.value;render();return}if(a==='sort-tasks'){taskSort=el.value;render();return}if(!['toggle-task','task-status'].includes(a))return;
 const p=curr(),q=p&&findTask(p,el.dataset.id);if(!q)return;
 if(a==='toggle-task'){setDone(q.t,el.checked);mutate(p)}
 else if(setTaskStatus(q.t,el.value))mutate(p);
 render();
});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.getAttribute('role')==='button'){e.preventDefault();e.target.click()}});
window.addEventListener('online',sync);window.addEventListener('focus',()=>dirty?sync():refresh());window.addEventListener('beforeunload',e=>{if(dirty&&!cacheOk){e.preventDefault();e.returnValue=''}});setInterval(()=>dirty?sync():refresh(),15000);
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(console.warn);
if(api)api.auth.getSession().then(({data,error})=>error?login(error.message):start(data.session)).catch(e=>login(e.message));else login('Connection library unavailable. Reload while online.');

