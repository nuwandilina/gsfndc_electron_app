import {createHash,randomBytes} from 'node:crypto';
import {chronologicalEvents,sortedEvents} from './sorted-events.js';
import {ReportCache} from './report-cache.js';
import {planningRecord, savePlanningRecord, savePlanningRequestEdit, savePlanningRevisedHeadCount, validatePlanningDate} from './new-planning-model.js';
import {ROLE,ROLE_ORDER,INCIDENT_SEVERITIES,MAX_IMAGES,MAX_IMAGE_SIZE,EMPLOYEE_EXTRA_FIELDS,trim,nz,pad,nowIso,uuid,newSalt,passwordHash,safeEqual,sha256Hex,appError,errorText,parseLocalDateTime} from './util.js';
let store,storage,iterations=Number(process.env.PBKDF2_ITERATIONS)||60000;
export function configureServices(s,f,opts={}){store=s;storage=f;invalidateProductivitySuggestionCache();invalidateOperatorProductivityEmployeeCache();if(opts.iterations)iterations=Number(opts.iterations);}
const rows=(c,f=[])=>store.list(c,f), byId=(c,id)=>store.getDoc(c,id), put=(c,r)=>store.setDoc(c,c==='employees'?r.username:c==='sessions'?r.token_hash:c==='team_leader_budgets'?r.team_leader_number:r.id,r);
async function* scanRows(collection,filters=[],fields,options){
 if(typeof store.scan==='function')yield* store.scan(collection,filters,fields,options);
 else yield* await rows(collection,filters);
}
const sort=(a,key)=>a.sort((x,y)=>String(x[key]??'').localeCompare(String(y[key]??'')));
const dbValue=v=>v===''?null:v;
async function searchPage(collection,{query,searchFields,fromDate,toDate,page,limit,deriveActivityDate=false}){
 if(!deriveActivityDate&&typeof store.searchPage==='function'){
  const filters=[];
  if(fromDate)filters.push(['activity_date','>=',fromDate]);
  if(toDate)filters.push(['activity_date','<=',toDate]);
  const result=await store.searchPage(collection,{
   query,searchFields,filters,
   orderBy:[['activity_date','DESC'],['activity_time','DESC']],
   limit,offset:page*limit
  });
  return {records:result.records,total:result.total,limit,page,pageCount:Math.ceil(result.total/limit)};
 }
 const offset=page*limit,records=[];
 const compare=(a,b)=>String(b.activity_date||'').localeCompare(String(a.activity_date||''))||String(b.activity_time||'').localeCompare(String(a.activity_time||''));
 let total=0;
 async function* matchingRows(){
  const source=query&&typeof store.scanSearch==='function'
   ?store.scanSearch(collection,{query,searchFields})
   :scanRows(collection);
  for await(const row of source){
   const activityDate=deriveActivityDate?normalizeDateText(row.activity_time):row.activity_date;
   if(fromDate&&(!activityDate||activityDate<fromDate))continue;
   if(toDate&&(!activityDate||activityDate>toDate))continue;
   if(query&&!searchFields.some(field=>String(row[field]??'').toLowerCase().includes(query)))continue;
   total++;
   yield deriveActivityDate?{...row,activity_date:activityDate}:row;
  }
 }
 let index=0;
 for await(const row of sortedEvents(matchingRows(),row=>row,compare)){
  if(index>=offset&&index<offset+limit)records.push(row);
  index++;
 }
 return {records,total,limit,page,pageCount:Math.ceil(total/limit)};
}
const one=async(c,f)=> (await rows(c,f))[0]||null;
const managerRoles=[ROLE.MANAGER,ROLE.SUPER_ADMIN], maintenance=[ROLE.TEAM_LEADER,ROLE.MANAGER,ROLE.SUPER_ADMIN];
export async function svcGetNewPlanningModel(actor,date){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 validatePlanningDate(date);
 return {...planningRecord(await byId('new_planning_model',date)),date};
}
export async function svcSaveNewPlanningModel(actor,date,stage,input,version){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 return savePlanningRecord(store,date,stage,input,version,account.username);
}
export async function svcEditNewPlanningModelRequest(actor,date,shiftKey,request,version){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 return savePlanningRequestEdit(store,date,shiftKey,request,version,account.username);
}
export async function svcSaveNewPlanningModelRevisedHeadCount(actor,date,shiftKey,headCount,version){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 return savePlanningRevisedHeadCount(store,date,shiftKey,headCount,version,account.username);
}
const isManager=a=>managerRoles.includes(a.role);
const productivityReportRoles=[...managerRoles,ROLE.TEAM_LEADER];
function requireProductivityReportAccess(account){requireRole(account,productivityReportRoles);}
function employeeAssignedToLeader(account,employee){return account.role!==ROLE.TEAM_LEADER||String(employee?.reporting_line||'').trim().toUpperCase()===String(account.employeeNumber||'').trim().toUpperCase();}
function employeeIsActive(r){return r?.is_active!==false&&r?.is_active!==0;}
export function accountFromRow(r){const a={username:r.username,employeeNumber:r.employee_number,name:r.employee_name,telephone:nz(r.telephone),contactEmail:nz(r.contact_email),role:r.user_role,createdAt:r.created_at,isActive:employeeIsActive(r),inactiveReason:nz(r.inactive_reason)};for(const f of EMPLOYEE_EXTRA_FIELDS)a[f.key]=nz(r[f.column]);return a;}
export async function requireAccount(account){const r=account?await byId('employees',account.username):null;if(!r)throw appError('Your account no longer exists. Sign in again.',401);return accountFromRow(r);}
function requireRole(a,roles){if(!roles.includes(a.role))throw appError('You do not have permission to do that.',403);}
export function normalizeDateText(text){text=trim(String(text??''));let m,y,mo,d;if(/^\d{4,5}(\.\d+)?$/.test(text)&&+text>=1&&+text<2958466){const dt=new Date(Date.UTC(1899,11,30)+Math.floor(+text)*86400000);return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth()+1)}-${pad(dt.getUTCDate())}`;}text=text.replace(/[T\s]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([AaPp][Mm])?\s*(Z|[+-]\d{2}:?\d{2})?$/,'');if((m=/^(\d{4})[-\/. ](\d{1,2})[-\/. ](\d{1,2})$/.exec(text))){y=+m[1];mo=+m[2];d=+m[3];}else if((m=/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2}|\d{4})$/.exec(text))){d=+m[1];mo=+m[2];y=+m[3];}else if((m=/^(\d{1,2})(?:st|nd|rd|th)?[-\/. ,]+([A-Za-z]{3,})\.?[-\/. ,]+(\d{2}|\d{4})$/.exec(text))){d=+m[1];mo=monthIndex(m[2]);y=+m[3];}else if((m=/^(?:[A-Za-z]{3,},?\s+)?([A-Za-z]{3,})\.?[-\/. ]+(\d{1,2})(?:st|nd|rd|th)?,?[-\/. ]+(?:[\d:]+\s+)?(?:[A-Z]{2,5}[+-]?\d{0,4}\s+)?(\d{4})$/.exec(text))){mo=monthIndex(m[1]);d=+m[2];y=+m[3];}else return null;if(!mo)return null;if(y<100)y+=y<70?2000:1900;const dt=new Date(y,mo-1,d);if(dt.getFullYear()!==y||dt.getMonth()!==mo-1||dt.getDate()!==d)return null;return `${y}-${pad(mo)}-${pad(d)}`;}
function monthIndex(s){return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].findIndex(x=>s.toLowerCase().startsWith(x.toLowerCase()))+1;}
const authToken=()=>randomBytes(32).toString('hex');
async function createSession(username){const token=authToken(),token_hash=sha256Hex(token),expires_at=new Date(Date.now()+30*86400000).toISOString();for(const s of await rows('sessions',[['expires_at','<',nowIso()]]))await store.deleteDoc('sessions',s.token_hash);await put('sessions',{token_hash,username,expires_at});return token;}
export async function svcAccountForToken(token){if(!token)return null;const hash=sha256Hex(token),s=await byId('sessions',hash);if(!s)return null;if(s.expires_at<=nowIso()){await store.deleteDoc('sessions',hash);return null;}const e=await byId('employees',s.username);return e?accountFromRow(e):null;}
export async function svcEndSession(token){if(token)await store.deleteDoc('sessions',sha256Hex(token));}
export async function svcRegister(form){const username=trim(form.username).toUpperCase(),number=trim(form.employeeNumber).toUpperCase(),name=trim(form.employeeName),telephone=trim(form.telephone),email=trim(form.email).toLowerCase(),password=form.password;if(!username||username!==number)throw appError('Username must match the employee number.');if(!name||!telephone||!email||typeof password!=='string'||password.length<8)throw appError('Complete all required fields. Passwords must be at least 8 characters.');if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw appError('Enter a valid email address.');const salt=newSalt(),hash=passwordHash(password,salt,iterations);const row=await store.transaction(async tx=>{if((await tx.list('employees',[['username','==',username]])).length||(await tx.list('employees',[['employee_number','==',number]])).length)throw appError('An account with this employee number already exists.',409);const role=(await tx.list('employees')).length?ROLE.NORMAL_USER:ROLE.SUPER_ADMIN;const r={username,employee_number:number,employee_name:name,telephone,contact_email:email,user_role:role,password_salt:salt,password_hash:hash,password_iterations:iterations,created_at:nowIso(),is_active:true,inactive_reason:null,...Object.fromEntries(EMPLOYEE_EXTRA_FIELDS.map(f=>[f.column,null]))};await tx.setDoc('employees',username,r);return r;});invalidateOperatorProductivityEmployeeCache();return {account:accountFromRow(row),token:await createSession(username)};}export async function svcLogin(username,password,remember){const fail=appError('That username and password combination was not found.',401);username=trim(username);if(!username||!password)throw fail;const r=await byId('employees',username.toUpperCase())||await one('employees',[['contact_email','==',username.toLowerCase()]]);if(!r||!safeEqual(passwordHash(password,r.password_salt,Number(r.password_iterations)),r.password_hash))throw fail;const token=await createSession(r.username);return {account:accountFromRow(r),token,remember:!!remember};}
export async function svcChangePassword(actor,currentPassword,newPassword,currentToken){if(typeof newPassword!=='string'||newPassword.length<8)throw appError('The new password must be at least 8 characters.');const r=await byId('employees',actor.username);if(!r)throw appError('Your account no longer exists. Sign in again.',401);if(!safeEqual(passwordHash(currentPassword||'',r.password_salt,Number(r.password_iterations)),r.password_hash))throw appError('Current password is incorrect.');const salt=newSalt(),hash=passwordHash(newPassword,salt,iterations);await store.batch(async tx=>{await tx.updateDoc('employees',r.username,{password_salt:salt,password_hash:hash,password_iterations:iterations});for(const s of await tx.list('sessions',[['username','==',r.username]]))if(!currentToken||s.token_hash!==sha256Hex(currentToken))await tx.deleteDoc('sessions',s.token_hash);});}
const extrasRead=r=>accountFromRow(r);
async function findRole(raw,role,label){const tag=/^(.*?)\s*\(([^()]+)\)\s*$/.exec(raw),number=(tag?tag[2]:raw).toUpperCase(),name=(tag?tag[1]:raw).replace(/\s+/g,' ').toLowerCase(),all=await rows('employees',[['user_role','==',role]]);for(const r of all)if(String(r.employee_number).toUpperCase()===number)return r.employee_number;const matches=all.filter(r=>trim(nz(r.employee_name)).replace(/\s+/g,' ').toLowerCase()===name);if(matches.length===1)return matches[0].employee_number;if(matches.length>1)throw appError(`${label} "${raw}" matches more than one ${role==='TEAM_LEADER'?'Team Leader':'Manager'}; use the employee number.`);throw appError(`${label} "${raw}" is not a ${role==='TEAM_LEADER'?'Team Leader':'Manager'} (no matching employee number or name).`);}
async function resolveEmployeeExtraFields(form,existing){const out={byKey:{shiftTime:''}};for(const f of EMPLOYEE_EXTRA_FIELDS){const raw=trim(form[f.key]===undefined||form[f.key]===null?(existing&&form[f.key]===undefined?nz(existing[f.column]):''):String(form[f.key]));let v=raw;const keep=existing&&raw&& !['date','number','text'].includes(f.kind)&&raw===nz(existing[f.column]);if(keep){if(f.kind==='shift')out.byKey.shiftTime=nz(existing.shift_time);}else if(raw){if(f.kind==='date'){v=normalizeDateText(raw);if(!v)throw appError(f.header+' must be a valid date (dd/mm/yyyy).');}else if(f.kind==='type'){const x=await one('employment_types',[['normalized_name','==',raw.toLowerCase()]]);if(!x)throw appError(`Core/Agency "${raw}" is not in the Core/Agency master list.`);v=x.type_name;}else if(f.kind==='skill'){const x=await one('skill_tasks',[['normalized_name','==',raw.toLowerCase()]]);if(!x)throw appError(`Skill/Task "${raw}" is not in the Skill/Task master list.`);v=x.skill_name;}else if(f.kind==='finance'){const x=await one('finance_codes',[['normalized_name','==',raw.toLowerCase()]]);if(!x)throw appError(`Finance "${raw}" is not in the Finance master list.`);v=x.finance_name;}else if(f.kind==='shift'){const x=await one('shifts',[['normalized_name','==',raw.toLowerCase()]]);if(!x)throw appError(`Shift "${raw}" is not in the Shift master list.`);v=x.shift_name;out.byKey.shiftTime=nz(x.shift_time);}else if(f.kind==='leader')v=await findRole(raw,ROLE.TEAM_LEADER,'Reporting Line');else if(f.kind==='manager')v=await findRole(raw,ROLE.MANAGER,'Reporting Manager');else if(f.kind==='number'){v=Number(raw);if(!Number.isFinite(v)||v<0)throw appError(f.header+' must be a number, 0 or more.');}else if(raw.length>f.max)throw appError(f.header+' is too long (maximum '+f.max+' characters).');}if(f.key!=='shiftTime')out.byKey[f.key]=v;}if(!out.byKey.shift)out.byKey.shiftTime='';if(out.byKey.holidayLeft===''&&out.byKey.holidayEntitled!=='')out.byKey.holidayLeft=out.byKey.holidayEntitled-(out.byKey.holidayTaken===''?0:out.byKey.holidayTaken);return Object.fromEntries(EMPLOYEE_EXTRA_FIELDS.map(f=>[f.column,out.byKey[f.key]]));}
export async function parseEmployeeExtras(form,existing){const fields=await resolveEmployeeExtraFields(form,existing),byKey={shiftTime:fields.shift_time};for(const f of EMPLOYEE_EXTRA_FIELDS)if(f.key!=='shiftTime')byKey[f.key]=fields[f.column];return {columns:EMPLOYEE_EXTRA_FIELDS.map(f=>f.column),values:EMPLOYEE_EXTRA_FIELDS.map(f=>fields[f.column]),byKey};}function creatableRoles(a){return a.role===ROLE.SUPER_ADMIN?ROLE_ORDER:a.role===ROLE.TEAM_LEADER?[ROLE.NORMAL_USER]:[ROLE.NORMAL_USER,ROLE.TEAM_LEADER,ROLE.MANAGER];}
async function createEmployeeRecord(actor,form,lenient=false){
 const number=trim(form.employeeNumber).toUpperCase(),suppliedUsername=trim(form.username),name=trim(form.employeeName),telephone=trim(form.telephone),email=trim(form.contactEmail).toLowerCase(),role=trim(form.role)||ROLE.NORMAL_USER;
 if(!lenient&&form.username!==undefined&&!suppliedUsername)throw appError('Username is required.');
 const username=(suppliedUsername||number).toUpperCase();
 let password=form.password==null?'':String(form.password);
 if(lenient&&!password)password=number;
 if(lenient){
  if(!number||!username||!name)throw appError('Emp ID, username and Emp Name are required.');
 }else{
  if(!number)throw appError('Employee number is required.');
  if(!username)throw appError('Username is required.');
  if(!name)throw appError('Full name is required.');
 }
 if(username.length>80)throw appError('Username is too long (maximum 80 characters).');
 if(!creatableRoles(actor).includes(role))throw appError('Invalid role, or you cannot create that role.');
 if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw appError('Enter a valid email address.');
 if(password.length<8&&!(lenient&&password===number))throw appError('Passwords must be at least 8 characters.');
 if(actor.role===ROLE.TEAM_LEADER){
  const rl=trim(form.reportingLine);
  if(rl&&await findRole(rl,ROLE.TEAM_LEADER,'Reporting Line')!==actor.employeeNumber)throw appError('You can only assign employees to your own team.');
  form={...form,reportingLine:actor.employeeNumber};
 }
 const fields=await resolveEmployeeExtraFields(form),salt=newSalt(),hash=passwordHash(password,salt,iterations);
 await store.batch(async tx=>{
  const [u,n,e]=await Promise.all([tx.list('employees',[['username','==',username]]),tx.list('employees',[['employee_number','==',number]]),email?tx.list('employees',[['contact_email','==',email]]):[]]);
  if(u.length||n.length||e.length)throw appError('An account with this username, employee number or email already exists.',409);
   await tx.setDoc('employees',username,{username,employee_number:number,employee_name:name,telephone:dbValue(telephone),contact_email:dbValue(email),user_role:role,password_salt:salt,password_hash:hash,password_iterations:iterations,created_at:nowIso(),is_active:true,inactive_reason:null,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,dbValue(v)]))});
 });
}
export async function svcListEmployees(actor){const a=await requireAccount(actor);requireRole(a,[ROLE.SUPER_ADMIN,ROLE.TEAM_LEADER]);let rs=a.role===ROLE.SUPER_ADMIN?await rows('employees'):await rows('employees',[['reporting_line','==',a.employeeNumber]]);return sort(rs,'employee_name').map(accountFromRow);}
export async function svcCreateEmployee(actor,form){const a=await requireAccount(actor);requireRole(a,maintenance);await createEmployeeRecord(a,form);invalidateOperatorProductivityEmployeeCache();}
export async function svcImportEmployees(actor,items){const a=await requireAccount(actor);requireRole(a,maintenance);if(!items.length)throw appError('The spreadsheet has no employee rows.');if(items.length>500)throw appError('Import up to 500 employees at a time.');const result={created:0,errors:[]};for(const item of items)try{await createEmployeeRecord(a,item,true);result.created++;}catch(e){result.errors.push('Row '+item.row+': '+errorText(e,'Could not create employee.'));}if(result.created)invalidateOperatorProductivityEmployeeCache();return result;}
export async function svcUpdateEmployee(actor,username,updates){
 const a=await requireAccount(actor);requireRole(a,[ROLE.SUPER_ADMIN,ROLE.TEAM_LEADER]);
 const ex=await byId('employees',String(username).toUpperCase());
 if(!ex)throw appError('Employee account no longer exists.',404);
 if(a.role===ROLE.TEAM_LEADER&&(ex.reporting_line!==a.employeeNumber||ex.user_role!==ROLE.NORMAL_USER))throw appError('You can only edit normal users allocated to your team.',403);
   const number=trim(updates.employeeNumber).toUpperCase(),name=trim(updates.employeeName),telephone=trim(updates.telephone);
   const isActive=updates.isActive===undefined?employeeIsActive(ex):updates.isActive;
   if(typeof isActive!=='boolean')throw appError('Select whether the employee is active.');
   const inactiveReason=trim(updates.inactiveReason===undefined?nz(ex.inactive_reason):updates.inactiveReason);
   if(!isActive&&!inactiveReason)throw appError('Enter a reason for marking this employee inactive.');
   if(inactiveReason.length>500)throw appError('Inactive reason must be 500 characters or fewer.');
  const requestedUsername=updates.username===undefined?null:trim(updates.username).toUpperCase();
  const currentUsername=trim(ex.username).toUpperCase();
  const targetUsername=a.role===ROLE.SUPER_ADMIN
   ?requestedUsername===null?number:requestedUsername!==currentUsername?requestedUsername:number!==trim(ex.employee_number).toUpperCase()&&currentUsername===trim(ex.employee_number).toUpperCase()?number:currentUsername
   :currentUsername;
 const email=trim(updates.contactEmail===undefined?nz(ex.contact_email):updates.contactEmail).toLowerCase(),role=updates.role===undefined?ex.user_role:updates.role;
  if(!number||!targetUsername||targetUsername.length>80||!name||!ROLE_ORDER.includes(role))throw appError('Enter valid employee details and a valid role.');
  if(a.role!==ROLE.SUPER_ADMIN&&requestedUsername!==null&&requestedUsername!==currentUsername)throw appError('Only Super Admins can change usernames.',403);
 if(a.role===ROLE.TEAM_LEADER&&(number!==ex.employee_number||role!==ex.user_role||(updates.reportingLine!==undefined&&trim(updates.reportingLine)!==a.employeeNumber)))throw appError('Team leaders cannot change employee numbers, roles, or reporting lines.',403);
 if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw appError('Enter a valid email address.');
 const fields=await resolveEmployeeExtraFields(updates,ex);
 const updatedAccount=await store.batch(async tx=>{
  if(ex.user_role===ROLE.SUPER_ADMIN&&role!==ROLE.SUPER_ADMIN&&(await tx.list('employees',[['user_role','==',ROLE.SUPER_ADMIN]])).length<=1)throw appError('At least one Super Admin must remain.');
    if(targetUsername!==ex.username&&(await tx.list('employees')).some(employee=>employee.username!==ex.username&&trim(employee.username).toUpperCase()===targetUsername))throw appError('That username is already assigned to another account.',409);
   if(number!==ex.employee_number&&(await tx.list('employees',[['employee_number','==',number]])).length)throw appError('That employee number is already assigned to another account.',409);
     const updated={...ex,username:targetUsername,employee_number:number,employee_name:name,telephone:dbValue(telephone),contact_email:dbValue(email),user_role:role,is_active:isActive,inactive_reason:isActive?null:inactiveReason,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,dbValue(v)]))};
  await tx.deleteDoc('employees',ex.username);
    await tx.setDoc('employees',targetUsername,updated);
    for(const s of await tx.list('sessions',[['username','==',ex.username]]))await tx.updateDoc('sessions',s.token_hash,{username:targetUsername});
  for(const e of await tx.list('employees',[['reporting_line','==',ex.employee_number]]))await tx.updateDoc('employees',e.username,{reporting_line:number});
  for(const e of await tx.list('employees',[['reporting_manager','==',ex.employee_number]]))await tx.updateDoc('employees',e.username,{reporting_manager:number});
  for(const i of await tx.list('incidents',[['reporter_number','==',ex.employee_number]]))await tx.updateDoc('incidents',i.id,{reporter_number:number,reporter_name:name});
  for(const i of await tx.list('incidents',[['team_leader_number','==',ex.employee_number]]))await tx.updateDoc('incidents',i.id,{team_leader_number:number,team_leader_name:name});
  return accountFromRow(updated);
 });
 invalidateOperatorProductivityEmployeeCache();
 return updatedAccount;
}
export async function svcDeleteEmployee(actor,username){
 const a=await requireAccount(actor);requireRole(a,[ROLE.SUPER_ADMIN]);
 username=String(username).toUpperCase();
 if(a.username===username)throw appError('You cannot delete your own account.');
 const ex=await byId('employees',username);
 if(!ex)throw appError('Employee account no longer exists.',404);
 if(ex.user_role===ROLE.SUPER_ADMIN&&(await rows('employees',[['user_role','==',ROLE.SUPER_ADMIN]])).length<=1)throw appError('At least one Super Admin must remain.');
 for(const s of await rows('sessions',[['username','==',username]]))await store.deleteDoc('sessions',s.token_hash);
 for(const i of await rows('incidents',[['reporter_number','==',ex.employee_number]])){
  for(const im of await rows('incident_images',[['incident_id','==',i.id]])){
   await storage.delete(im.storage_path);
   await store.deleteDoc('incident_images',im.id);
  }
  await store.deleteDoc('incidents',i.id);
 }
 await store.deleteDoc('employees',username);
 invalidateOperatorProductivityEmployeeCache();
}
export async function svcTeamLeaders(){return sort(await rows('employees',[['user_role','==',ROLE.TEAM_LEADER]]),'employee_name').map(r=>({number:r.employee_number,name:r.employee_name}));}
export async function svcManagers(){return sort(await rows('employees',[['user_role','==',ROLE.MANAGER]]),'employee_name').map(r=>({number:r.employee_number,name:r.employee_name}));}
export async function svcEmployeeOverview(actor){const a=await requireAccount(actor);requireRole(a,maintenance);const rs=isManager(a)?await rows('employees'):await rows('employees',[['reporting_line','==',a.employeeNumber]]);return sort(rs,'employee_name').map(accountFromRow);}
function dateDay(key){return Math.round(Date.UTC(+key.slice(0,4),+key.slice(5,7)-1,+key.slice(8,10))/86400000);}
function dateKey(n){const d=new Date(n*86400000);return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;}
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
export async function svcDashboardSummary(actor){await requireAccount(actor);const out={employees:0,teamLeaders:0,managers:0,superAdmins:0,normalUsers:0,core:0,agency:0,areas:(await rows('warehouse_areas')).length,shifts:(await rows('shifts')).length,newStarters:0},since=new Date();since.setDate(since.getDate()-30);const key=`${since.getFullYear()}-${pad(since.getMonth()+1)}-${pad(since.getDate())}`;for(const r of await rows('employees')){out.employees++;if(r.user_role===ROLE.TEAM_LEADER)out.teamLeaders++;else if(r.user_role===ROLE.MANAGER)out.managers++;else if(r.user_role===ROLE.SUPER_ADMIN)out.superAdmins++;else out.normalUsers++;const t=nz(r.employment_type).toLowerCase();if(t==='core')out.core++;if(t==='agency')out.agency++;if(nz(r.start_date)>=key)out.newStarters++;}return out;}
export async function svcAttendanceCoverage(actor,from,to){const a=await requireAccount(actor);requireRole(a,maintenance);from=normalizeDateText(from);to=normalizeDateText(to);if(!from||!to||from>to)throw appError('Choose a valid attendance date range.');const leaders=a.role===ROLE.TEAM_LEADER?[{number:a.employeeNumber,name:a.name}]:await svcTeamLeaders(),att=await rows('attendance',[['attendance_date','>=',from],['attendance_date','<=',to]]),emps=await rows('employees');return leaders.map(l=>{const members=new Set(emps.filter(e=>e.reporting_line===l.number).map(e=>e.employee_number));return {leaderNumber:l.number,leaderName:l.name,presentCount:new Set(att.filter(x=>members.has(x.employee_number)&&x.attendance_status==='P').map(x=>x.employee_number)).size};});}
export async function svcWorkforceAttendance(actor,days){const a=await requireAccount(actor);requireRole(a,maintenance);days=Math.max(1,Math.min(366,parseInt(days,10)||30));const now=new Date(),since=new Date(now.getFullYear(),now.getMonth(),now.getDate()-(days-1)),from=`${since.getFullYear()}-${pad(since.getMonth()+1)}-${pad(since.getDate())}`,to=today(),all=await rows('attendance',[['attendance_date','>=',from],['attendance_date','<=',to]]),emps=await rows('employees'),scope=isManager(a)?null:new Set(emps.filter(e=>e.reporting_line===a.employeeNumber).map(e=>e.employee_number)),filtered=all.filter(x=>!scope||scope.has(x.employee_number)),groups=new Map();for(const r of filtered){const k=r.attendance_date+'|'+nz(r.attendance_status).toUpperCase();groups.set(k,(groups.get(k)||0)+1);}const statuses=sort(await rows('attendance_statuses'),'status_code').map(s=>({code:nz(s.status_code).toUpperCase(),description:nz(s.description)}));return {from,to,counts:[...groups].map(([k,count])=>{const [date,status]=k.split('|');return {date,status,count};}).sort((x,y)=>x.date.localeCompare(y.date)||x.status.localeCompare(y.status)),statuses};}
export async function svcDailyAttendance(actor,date){const a=await requireAccount(actor);requireRole(a,maintenance);date=normalizeDateText(date);if(!date)throw appError('Choose a valid attendance date.');const manager=isManager(a),emps=await rows('employees'),emap=new Map(emps.map(e=>[e.employee_number,e])),leaders=await svcTeamLeaders(),statuses=sort(await rows('attendance_statuses'),'status_code'),ats=await rows('attendance',[['attendance_date','==',date]]),scoped=manager?emps.filter(e=>e.user_role===ROLE.NORMAL_USER):emps.filter(e=>e.reporting_line===a.employeeNumber),records=[],seen=new Set();for(const r of ats){const e=emap.get(r.employee_number);if(!manager&&(!e||e.reporting_line!==a.employeeNumber))continue;seen.add(r.employee_number);const line=nz(e?.reporting_line);records.push({employeeNumber:nz(r.employee_number),name:nz(e?.employee_name)||nz(r.employee_name),finance:nz(e?.finance)||nz(r.finance),skillTask:nz(e?.skill_task)||nz(r.skill_task),shift:nz(e?.shift),employmentType:nz(e?.employment_type),leaderNumber:line,leaderName:line?(emps.find(x=>x.employee_number===line)?.employee_name||line):'Unassigned',date:nz(r.attendance_date),time:nz(r.attendance_time),status:nz(r.attendance_status).toUpperCase(),createdBy:nz(r.created_by)});}records.sort((x,y)=>x.name.localeCompare(y.name));const notRecorded=scoped.filter(e=>!seen.has(e.employee_number)).sort((x,y)=>x.employee_name.localeCompare(y.employee_name)).map(e=>({employeeNumber:nz(e.employee_number),name:nz(e.employee_name),shift:nz(e.shift),leaderNumber:nz(e.reporting_line),leaderName:e.reporting_line?(emps.find(x=>x.employee_number===e.reporting_line)?.employee_name||e.reporting_line):'Unassigned'}));return {date,records,notRecorded,leaders:leaders.filter(l=>manager||l.number===a.employeeNumber),statuses:statuses.map(s=>({code:nz(s.status_code).toUpperCase(),description:nz(s.description)}))};}
export async function svcEmployeeReport(actor,employeeNumber){const a=await requireAccount(actor);requireRole(a,maintenance);employeeNumber=trim(employeeNumber);const r=(await rows('employees',[['employee_number','==',employeeNumber]]))[0];if(!r)throw appError('Employee not found.',404);if(!isManager(a)&&nz(r.reporting_line).toUpperCase()!==a.employeeNumber.toUpperCase()&&nz(r.employee_number).toUpperCase()!==a.employeeNumber.toUpperCase())throw appError('You can only view reports for employees in your reporting line.',403);const ats=sort(await rows('attendance',[['employee_number','==',r.employee_number]]),'attendance_date'),incs=sort(await rows('incidents',[['reporter_number','==',r.employee_number]]),'occurred_at'),statuses=sort(await rows('attendance_statuses'),'status_code');return {employee:accountFromRow(r),attendance:ats.map(x=>({date:nz(x.attendance_date),time:nz(x.attendance_time),status:nz(x.attendance_status).toUpperCase()})),incidents:incs.map(x=>({occurredAt:nz(x.occurred_at),severity:nz(x.severity),type:nz(x.incident_type)})),statuses:statuses.map(s=>({code:nz(s.status_code).toUpperCase(),description:nz(s.description)}))};}
export async function svcFteReport(actor,from,to){const a=await requireAccount(actor);requireRole(a,maintenance);from=normalizeDateText(from);to=normalizeDateText(to);if(!from||!to)throw appError('Choose a valid From and To date.');if(from>to)throw appError('The From date must be on or before the To date.');if(dateDay(to)-dateDay(from)+1>366)throw appError('Choose a date range of up to 366 days.');const last=to<today()?to:today(),employees=await rows('employees'),scope=employees.filter(e=>(isManager(a)?true:e.reporting_line===a.employeeNumber)&&(!isManager(a)||e.user_role===ROLE.NORMAL_USER)&&(!normalizeDateText(e.start_date)||normalizeDateText(e.start_date)<=last)),att=await rows('attendance',[['attendance_date','>=',from],['attendance_date','<=',last<from?from:last]]),weeks=[],firstMonday=dateDay(from)-((dateDay(from)+3)%7),byNo=new Map(),leaders=new Map(),types=new Map();for(const e of scope){const start=normalizeDateText(e.start_date)||'',line=nz(e.reporting_line),leaderName=employees.find(x=>x.employee_number===line)?.employee_name||line||'Unassigned',type=nz(e.employment_type)||'Not set',entry={number:e.employee_number,start,line,leaderName,type,hours:0};byNo.set(e.employee_number,entry);const l=leaders.get(line)||{number:line,name:leaderName,headcount:0,hours:0};l.headcount++;leaders.set(line,l);const t=types.get(type)||{type,headcount:0,hours:0};t.headcount++;types.set(type,t);}const weekMap=new Map();for(let n=firstMonday;n<=dateDay(last);n+=7){let weekdays=0;for(let i=0;i<5;i++)if(n+i>=dateDay(from)&&n+i<=dateDay(last))weekdays++;let hc=scope.filter(e=>!normalizeDateText(e.start_date)||dateDay(normalizeDateText(e.start_date))<=Math.min(n+6,dateDay(last))).length;const w={start:dateKey(n),end:dateKey(n+6),weekdays,contracted:Math.round(hc*weekdays/5*100)/100,hours:0,worked:0};weeks.push(w);weekMap.set(n,w);}for(const r of att){const e=byNo.get(r.employee_number),key=normalizeDateText(r.attendance_date);if(!e||r.attendance_status!=='P'||!key)continue;const n=dateDay(key),w=weekMap.get(n-((n+3)%7));if((n+3)%7>4||!w||key>last)continue;e.hours+=7.5;w.hours+=7.5;}const totalWeekdays=weeks.reduce((x,w)=>x+w.weekdays,0),totalHours=[...byNo.values()].reduce((x,e)=>x+e.hours,0),fteOf=h=>totalWeekdays?Math.round(h/(7.5*totalWeekdays)*100)/100:0;for(const w of weeks)w.worked=Math.round(w.hours/37.5*100)/100;for(const e of byNo.values()){leaders.get(e.line).hours+=e.hours;types.get(e.type).hours+=e.hours;}const ls=[...leaders.values()].map(x=>({...x,fte:fteOf(x.hours)})).sort((x,y)=>x.name.localeCompare(y.name)),ts=[...types.values()].map(x=>({...x,fte:fteOf(x.hours)})).sort((x,y)=>x.type.localeCompare(y.type)),avg=fteOf(totalHours),count=scope.length;return {from,to,hoursPerWeek:37.5,weeks,leaders:ls,types:ts,totals:{headcount:count,contracted:count,contractedHours:Math.round(count*37.5*100)/100,actualHours:Math.round(avg*37.5*100)/100,hours:Math.round(totalHours*100)/100,fte:avg,gap:Math.round((count-avg)*100)/100,utilisation:count?Math.round(avg/count*100):0}};}
async function leaderNumber(value){value=trim(value);if(!value)throw appError('Select a team leader.');if(!(await rows('employees',[['employee_number','==',value],['user_role','==',ROLE.TEAM_LEADER]])).length)throw appError('Select a valid team leader.',404);return value;}
export async function svcGetTeamLeaderBudget(actor,leader){requireRole(await requireAccount(actor),managerRoles);leader=await leaderNumber(leader);const r=await byId('team_leader_budgets',leader);return r?{leaderNumber:leader,budget:String(r.budget_headcount),revised:String(r.revised_budget_headcount),updatedAt:nz(r.updated_at)}:{leaderNumber:leader,budget:'',revised:'',updatedAt:''};}
function budgetCount(v,label){v=trim(v);if(!/^\d{1,7}$/.test(v))throw appError(label+' must be a whole number of 0 or more.');return parseInt(v,10);}
export async function svcSaveTeamLeaderBudget(actor,leader,budget,revised){const a=await requireAccount(actor);requireRole(a,managerRoles);leader=await leaderNumber(leader);const b=budgetCount(budget,'Budget head count'),r=budgetCount(revised,'Revised budget head count'),updated_at=nowIso(),existing=await byId('team_leader_budgets',leader);await store.setDoc('team_leader_budgets',leader,{team_leader_number:leader,budget_headcount:b,revised_budget_headcount:r,updated_by:a.employeeNumber,updated_at});}
export async function svcDeleteTeamLeaderBudget(actor,leader){requireRole(await requireAccount(actor),managerRoles);leader=await leaderNumber(leader);if(!await byId('team_leader_budgets',leader))throw appError('Team leader budget no longer exists.',404);await store.deleteDoc('team_leader_budgets',leader);}
export async function svcListTeamLeaderBudgets(actor){requireRole(await requireAccount(actor),managerRoles);const names=Object.fromEntries((await svcTeamLeaders()).map(x=>[x.number,x.name])),out=[];for(const r of await rows('team_leader_budgets'))if(names[r.team_leader_number])out.push({leaderNumber:r.team_leader_number,leaderName:names[r.team_leader_number],budget:r.budget_headcount,revised:r.revised_budget_headcount,updatedAt:nz(r.updated_at)});return out.sort((a,b)=>a.leaderName.localeCompare(b.leaderName));}
export async function svcListAttendanceStatuses(actor){requireRole(await requireAccount(actor),maintenance);return sort(await rows('attendance_statuses'),'status_code').map(r=>({id:r.id,code:r.status_code,description:r.description}));}
function statusValues(code,description){code=trim(code).toUpperCase();description=trim(description);if(!/^[A-Z0-9]{1,10}$/.test(code))throw appError('Status code must contain 1 to 10 letters or numbers.');if(!description||description.length>100)throw appError('Enter a status description up to 100 characters.');return {code,normalized:code.toLowerCase(),description};}
export async function svcAddAttendanceStatus(actor,code,description){requireRole(await requireAccount(actor),maintenance);const x=statusValues(code,description);if((await rows('attendance_statuses',[['normalized_code','==',x.normalized]])).length)throw appError('That attendance status code already exists.',409);const r={id:uuid(),status_code:x.code,description:x.description,normalized_code:x.normalized,created_at:nowIso()};await put('attendance_statuses',r);return {id:r.id,code:r.status_code,description:r.description};}
export async function svcUpdateAttendanceStatus(actor,id,code,description){requireRole(await requireAccount(actor),maintenance);const e=await byId('attendance_statuses',id);if(!e)throw appError('Attendance status no longer exists.',404);const x=statusValues(code,description);if(x.normalized!==e.normalized_code&&(await rows('attendance',[['attendance_status','==',e.status_code]])).length)throw appError('A status code used in attendance cannot be changed. Update its description instead.');if((await rows('attendance_statuses',[['normalized_code','==',x.normalized]])).some(r=>r.id!==id))throw appError('That attendance status code already exists.',409);await store.updateDoc('attendance_statuses',id,{status_code:x.code,description:x.description,normalized_code:x.normalized});return {id,code:x.code,description:x.description};}
export async function svcDeleteAttendanceStatus(actor,id){requireRole(await requireAccount(actor),maintenance);const e=await byId('attendance_statuses',id);if(!e)throw appError('Attendance status no longer exists.',404);if((await rows('attendance',[['attendance_status','==',e.status_code]])).length)throw appError('A status used in attendance cannot be deleted.');await store.deleteDoc('attendance_statuses',id);}
function shiftStartTime(v){return (/^((?:[01]\d|2[0-3]):[0-5]\d)-/.exec(trim(nz(v)))||[])[1]||'';}
async function attendanceLeaderFor(actor,requested){if(actor.role===ROLE.TEAM_LEADER)return actor.employeeNumber;requireRole(actor,managerRoles);requested=trim(requested).toUpperCase();if(!requested||!(await rows('employees',[['user_role','==',ROLE.TEAM_LEADER],['employee_number','==',requested]])).length)throw appError('Select a valid team leader for attendance.');return requested;}
export async function svcListAttendance(actor,date,defaultTime,freshEntry,requestedLeader){const a=await requireAccount(actor);requireRole(a,[ROLE.TEAM_LEADER,ROLE.MANAGER,ROLE.SUPER_ADMIN]);const lead=await attendanceLeaderFor(a,requestedLeader);date=normalizeDateText(date);if(!date)throw appError('Choose a valid attendance date.');defaultTime=trim(defaultTime)||'00:00';if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(defaultTime))throw appError('Choose a valid attendance time.');const emps=sort((await rows('employees',[['reporting_line','==',lead]])).filter(employeeIsActive),'employee_name'),saved=freshEntry?[]:await rows('attendance',[['attendance_date','==',date],['team_leader_number','==',lead]]);return emps.map(e=>{const s=saved.find(x=>x.employee_number===e.employee_number);return {employeeNumber:e.employee_number,name:e.employee_name,finance:nz(e.finance),skillTask:nz(e.skill_task),attendanceDate:date,attendanceTime:s?s.attendance_time:shiftStartTime(e.shift_time)||defaultTime,status:s?s.attendance_status:''};});}
export async function svcSaveAttendance(actor,records,requestedLeader){const a=await requireAccount(actor);requireRole(a,[ROLE.TEAM_LEADER,ROLE.MANAGER,ROLE.SUPER_ADMIN]);const lead=await attendanceLeaderFor(a,requestedLeader);if(!records||!records.length)throw appError('There are no allocated employees to save.');const byEmp={};for(const x of records){const number=trim(x.employeeNumber).toUpperCase(),status=trim(x.status),date=normalizeDateText(x.date),time=trim(x.time);if(!number||byEmp[number]!==undefined)throw appError('Attendance contains an invalid or duplicate employee.');if(!date)throw appError('Choose a valid attendance date for every employee.');if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw appError('Choose a valid attendance time for every employee.');const stat=await one('attendance_statuses',[['normalized_code','==',status.toLowerCase()]]);if(!stat)throw appError('Select an attendance value from the attendance status master.');byEmp[number]={date,time,status:stat.status_code};}await store.transaction(async tx=>{const emps=(await tx.list('employees',[['reporting_line','==',lead]])).filter(employeeIsActive),matches=[];for(const e of emps){const rec=byEmp[String(e.employee_number).toUpperCase()];if(!rec)continue;const found=await tx.list('attendance',[['attendance_date','==',rec.date],['employee_number','==',e.employee_number]]);matches.push({employee:e,entry:rec,existing:found[0]||null});}if(matches.length!==records.length)throw appError('The allocated employee list changed. Refresh the attendance form and try again.');const createdAt=nowIso();for(const {employee:e,entry,existing} of matches){if(existing)await tx.updateDoc('attendance',existing.id,{team_leader_number:lead,attendance_time:entry.time,attendance_status:entry.status});else{const r={id:uuid(),employee_number:e.employee_number,employee_name:e.employee_name,finance:dbValue(nz(e.finance)),skill_task:dbValue(nz(e.skill_task)),team_leader_number:lead,attendance_date:entry.date,attendance_time:entry.time,attendance_status:entry.status,created_by:a.employeeNumber,created_at:createdAt};await tx.setDoc('attendance',r.id,r);}}});return records.length;}const master={Areas:['warehouse_areas','area_name'],EmploymentTypes:['employment_types','type_name'],Finance:['finance_codes','finance_name'],Skills:['skill_tasks','skill_name'],Shifts:['shifts','shift_name']};
export async function svcListAreas(){return sort(await rows('warehouse_areas'),'area_name').map(r=>({id:r.id,name:r.area_name,createdAt:r.created_at}));}
export async function svcAddArea(actor,name){requireRole(await requireAccount(actor),maintenance);name=trim(name);if(!name)throw appError('Enter a warehouse area name.');if(name.length>100)throw appError('Warehouse area names can be up to 100 characters.');if((await rows('warehouse_areas',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That warehouse area already exists.',409);const area={id:uuid(),area_name:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('warehouse_areas',area);return {id:area.id,name,createdAt:area.created_at};}
export async function svcUpdateArea(actor,id,name){requireRole(await requireAccount(actor),maintenance);const area=await byId('warehouse_areas',id);if(!area)throw appError('Warehouse area no longer exists.',404);name=trim(name);if(!name)throw appError('Enter a warehouse area name.');if(name.length>100)throw appError('Warehouse area names can be up to 100 characters.');const normalized=name.toLowerCase();if((await rows('warehouse_areas',[['normalized_name','==',normalized]])).some(r=>r.id!==id))throw appError('That warehouse area already exists.',409);await store.updateDoc('warehouse_areas',id,{area_name:name,normalized_name:normalized});return {id,name};}
export async function svcDeleteArea(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('warehouse_areas',id);}
export async function svcListLocationTypes(){return sort(await rows('location_types'),'location_type').map(r=>({id:r.id,name:r.location_type,createdAt:r.created_at}));}
export async function svcAddLocationType(actor,name){requireRole(await requireAccount(actor),maintenance);name=trim(name);if(!name)throw appError('Enter a location type.');if(name.length>100)throw appError('Location types can be up to 100 characters.');if((await rows('location_types',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That location type already exists.',409);const item={id:uuid(),location_type:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('location_types',item);return {id:item.id,name,createdAt:item.created_at};}
export async function svcUpdateLocationType(actor,id,name){requireRole(await requireAccount(actor),maintenance);const item=await byId('location_types',id);if(!item)throw appError('Location type no longer exists.',404);name=trim(name);if(!name)throw appError('Enter a location type.');if(name.length>100)throw appError('Location types can be up to 100 characters.');const normalized=name.toLowerCase();if((await rows('location_types',[['normalized_name','==',normalized]])).some(r=>r.id!==id))throw appError('That location type already exists.',409);await store.updateDoc('location_types',id,{location_type:name,normalized_name:normalized});return {id,name};}
export async function svcDeleteLocationType(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('location_types',id);}
function locationValues(location) {
 const locationCode=trim(location?.locationCode).toUpperCase(),locationType=trim(location?.locationType),area=trim(location?.area);
 if(!locationCode||!locationType||!area)throw appError('Location Code, Location Type, and Area are required.');
 if(locationCode.length>40)throw appError('Location Code can be up to 40 characters.');
 if(locationType.length>100)throw appError('Location Type can be up to 100 characters.');
 if(area.length>100)throw appError('Area can be up to 100 characters.');
 return {locationCode,locationType,area,normalized:locationCode.toLowerCase()};
}
function locationFromRow(row){return {id:row.id,locationCode:row.location_code,locationType:row.location_type,area:row.area};}
export async function svcListLocations(actor){
 requireRole(await requireAccount(actor),managerRoles);
 return sort(await rows('locations'),'location_code').map(locationFromRow);
}
export async function svcAddLocation(actor,location){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 const values=locationValues(location),id=values.normalized;
 return store.transaction(async tx=>{
  if(await tx.getDoc('locations',id))throw appError('That location code already exists.',409);
  const row={id,location_code:values.locationCode,location_type:values.locationType,area:values.area,normalized_location_code:id,created_at:nowIso(),created_by:account.employeeNumber};
  await tx.setDoc('locations',id,row);
  return locationFromRow(row);
 });
}
export async function svcUpdateLocation(actor,id,location){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 id=trim(id).toLowerCase();
 if(!id)throw appError('Select a location to update.');
 const values=locationValues(location),newId=values.normalized;
 return store.transaction(async tx=>{
  const existing=await tx.getDoc('locations',id);
  if(!existing)throw appError('Location no longer exists.',404);
  if(newId!==id&&await tx.getDoc('locations',newId))throw appError('That location code already exists.',409);
  const row={...existing,id:newId,location_code:values.locationCode,location_type:values.locationType,area:values.area,normalized_location_code:newId,updated_at:nowIso(),updated_by:account.employeeNumber};
  await tx.setDoc('locations',newId,row);
  if(newId!==id)await tx.deleteDoc('locations',id);
  return locationFromRow(row);
 });
}
export async function svcImportLocations(actor,items){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 if(!Array.isArray(items)||!items.length)throw appError('The file has no location rows.');
 if(items.length>200000)throw appError('Import up to 200,000 locations at a time.');
 const result={created:0,errorCount:0,errors:[]},existing=new Set((await rows('locations')).map(row=>row.normalized_location_code||String(row.location_code||'').toLowerCase()));
 let pending=[];
 const addError=(row,message)=>{result.errorCount++;if(result.errors.length<100)result.errors.push('Row '+row+': '+message);};
 const flush=async()=>{
  if(!pending.length)return;
  const batch=pending;pending=[];
  await store.batch(async tx=>{for(const row of batch)await tx.setDoc('locations',row.id,row);});
  result.created+=batch.length;
 };
 for(let index=0;index<items.length;index++){
  const item=items[index],row=Number(item?.row)||index+2;
  try{
   const values=locationValues(item),id=values.normalized;
   if(existing.has(id)){addError(row,'That location code already exists.');continue;}
   existing.add(id);
   pending.push({id,location_code:values.locationCode,location_type:values.locationType,area:values.area,normalized_location_code:id,created_at:nowIso(),created_by:account.employeeNumber});
   if(pending.length>=450)await flush();
  }catch(error){addError(row,errorText(error,'Could not add location.'));}
 }
 await flush();
 result.errorsTruncated=result.errorCount>result.errors.length;
 return result;
}
export async function svcDeleteLocation(actor,id){
 requireRole(await requireAccount(actor),managerRoles);
 id=trim(id).toLowerCase();
 if(!id)throw appError('Select a location to delete.');
 const existing=await byId('locations',id);
 if(!existing)throw appError('Location no longer exists.',404);
 await store.deleteDoc('locations',id);
}
function operatorTargetFromRow(row){return {id:row.id,code:row.code,fromLocationType:row.from_location_type,toLocationType:row.to_location_type,primaryTarget:row.primary_target_per_hr_lpn,secondaryTarget:row.secondary_target_per_hr_lpn};}
export async function svcListOperatorTargets(actor){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 return sort(await rows('operator_targets'),'code').map(operatorTargetFromRow);
}
function operatorTargetNumber(value,label,optional=false){
 const text=trim(value);
 if(optional&&!text)return null;
 if(!text)throw appError(label+' is required.');
 const number=Number(text);
 if(!Number.isFinite(number)||number<0)throw appError(label+' must be a number 0 or more.');
 return number;
}
export async function svcSaveOperatorTarget(actor,id,target){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 id=trim(id);
 const code=trim(target?.code),normalized_code=code.toLowerCase();
 if(!code)throw appError('Enter an operator target code.');
 if(code.length>100)throw appError('Operator target codes can be up to 100 characters.');
 const from=await one('location_types',[['normalized_name','==',trim(target?.fromLocationType).toLowerCase()]]);
 const to=await one('location_types',[['normalized_name','==',trim(target?.toLocationType).toLowerCase()]]);
 if(!from)throw appError('Choose a current From location type.');
 if(!to)throw appError('Choose a current To location type.');
 const primary=operatorTargetNumber(target?.primaryTarget,'Primary target');
 const secondary=operatorTargetNumber(target?.secondaryTarget,'Secondary target',true);
 const duplicate=(await rows('operator_targets',[['normalized_code','==',normalized_code]])).find(row=>row.id!==id);
 if(duplicate)throw appError('That operator target code already exists.',409);
 const existing=id?await byId('operator_targets',id):null;
 if(id&&!existing)throw appError('Operator target no longer exists.',404);
 const targetId=id||uuid(),row={...(existing||{}),id:targetId,code,from_location_type:from.location_type,to_location_type:to.location_type,primary_target_per_hr_lpn:primary,secondary_target_per_hr_lpn:secondary,normalized_code,created_at:existing?.created_at||nowIso(),updated_at:existing?nowIso():null};
 await store.setDoc('operator_targets',targetId,row);
 return operatorTargetFromRow(row);
}
function productivityNameKey(value){return trim(value).replace(/\s+/g,' ').toLowerCase();}
function productivityNumber(value,label){const text=trim(value);if(!text)return null;const number=Number(text.replace(/,/g,''));if(!Number.isFinite(number)||number<0)throw appError(label+' must be a number 0 or more.');return number;}
function productivityFingerprint(row){
 const quantity=value=>value==null||trim(value)===''?null:Number(String(value).replace(/,/g,''));
 const canonical=[trim(row.activity_time??row.time),trim(row.employee_number??row.employeeNumber).toUpperCase(),productivityNameKey(row.employee_name??row.employeeName),trim(row.movement_id??row.movement),trim(row.movement_type??row.movementType),trim(row.action),trim(row.description),trim(row.product_code??row.productCode),trim(row.product),trim(row.from_location??row.fromLocation),trim(row.to_location??row.toLocation),trim(row.lpn),quantity(row.qty_to_move??row.qtyToMove),quantity(row.qty_moved??row.qtyMoved)];
 return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
async function renameEmployeeUsernameFromProductivityImport(employee,newUsername){
 const oldUsername=trim(employee.username),employeeNumber=trim(employee.employee_number).toUpperCase();
 if(!oldUsername||!newUsername||employeeNumber!==newUsername)throw appError('The employee username could not be safely matched to this productivity row.',409);
 return store.transaction(async tx=>{
  if(typeof tx.lock==='function')await tx.lock('productivity-username:'+oldUsername.toUpperCase());
  const current=await tx.getDoc('employees',oldUsername);
  if(!current){
   const reconciled=await tx.getDoc('employees',newUsername);
   if(reconciled&&trim(reconciled.employee_number).toUpperCase()===newUsername)return reconciled;
  }
  if(!current||trim(current.employee_number).toUpperCase()!==newUsername)throw appError('The employee record changed during this upload. Retry the row.',409);
  const allEmployees=await tx.list('employees');
  if(allEmployees.some(row=>trim(row.username).toUpperCase()===newUsername&&trim(row.username).toUpperCase()!==oldUsername.toUpperCase()))throw appError('That spreadsheet username is already assigned to another employee.',409);
  const usernameIsAnotherEmployeeNumber=allEmployees.some(row=>trim(row.employee_number).toUpperCase()===oldUsername.toUpperCase()&&trim(row.username).toUpperCase()!==oldUsername.toUpperCase());
  const legacyRows=await tx.list('productivity',[['employee_number','==',oldUsername]]);
  const rowsToRekey=usernameIsAnotherEmployeeNumber
   ?legacyRows.filter(row=>productivityNameKey(row.employee_name)===productivityNameKey(current.employee_name))
   :legacyRows;
   if(typeof tx.rekeyProductivityRows==='function'){
    await tx.rekeyProductivityRows(rowsToRekey.map(row=>({
     id:row.id,
     old_hash:row.dedupe_hash||productivityFingerprint(row),
     new_hash:productivityFingerprint({...row,employee_number:newUsername}),
     employee_number:newUsername,
     created_at:row.uploaded_at||nowIso()
    })));
   }else{
    const oldHashes=new Set();
    for(const row of rowsToRekey){
   const oldHash=row.dedupe_hash||productivityFingerprint(row),updated={...row,employee_number:newUsername};
   const newHash=productivityFingerprint(updated),oldKey=await tx.getDoc('productivity_import_keys',oldHash);
   await tx.updateDoc('productivity',row.id,{employee_number:newUsername,dedupe_hash:newHash});
   if(!await tx.getDoc('productivity_import_keys',newHash)){
    await tx.setDoc('productivity_import_keys',newHash,{id:newHash,created_at:oldKey?.created_at||row.uploaded_at||nowIso()});
   }
   oldHashes.add(oldHash);
  }
    for(const oldHash of oldHashes)await tx.deleteDoc('productivity_import_keys',oldHash);
   }
  await tx.deleteDoc('employees',oldUsername);
  const updated={...current,username:newUsername};
  await tx.setDoc('employees',newUsername,updated);
  for(const session of await tx.list('sessions',[['username','==',oldUsername]]))await tx.updateDoc('sessions',session.token_hash,{username:newUsername});
  return updated;
 });
}
async function ensureProductivityDedupeIndex(){
 const marker='__migration_v1__';
 if((await byId('productivity_import_keys',marker))?.complete)return;
 const seen=new Set();
 for await(const row of scanRows('productivity'))seen.add(row.dedupe_hash||productivityFingerprint(row));
 let batch=[];
 const flush=async()=>{if(!batch.length)return;const current=batch;batch=[];await store.batch(async tx=>{for(const id of current)await tx.setDoc('productivity_import_keys',id,{id,created_at:nowIso()});});};
 for(const hash of seen){batch.push(hash);if(batch.length>=400)await flush();}
 await flush();
 await store.setDoc('productivity_import_keys',marker,{id:marker,complete:true,created_at:nowIso()});
}
let productivitySuggestionCache=null,productivitySuggestionCacheAt=0,productivitySuggestionCachePromise=null,productivitySuggestionCacheVersion=0,operatorProductivityEmployeeCache=null,operatorProductivityEmployeeCacheAt=0,operatorProductivityEmployeeCachePromise=null,operatorProductivityEmployeeCacheVersion=0,operatorProductivityDashboardCache=new Map();
const movementProductivityReportCache=new ReportCache();
const PRODUCTIVITY_SUGGESTION_CACHE_MS=5*60*1000;
function invalidateProductivitySuggestionCache(){
 productivitySuggestionCache=null;
 productivitySuggestionCacheAt=0;
 productivitySuggestionCachePromise=null;
 productivitySuggestionCacheVersion++;
}
async function loadProductivitySuggestionIndex(){
 const cached=productivitySuggestionCache;
 if(cached&&Date.now()-productivitySuggestionCacheAt<PRODUCTIVITY_SUGGESTION_CACHE_MS)return cached;
 if(!productivitySuggestionCachePromise){
  const version=productivitySuggestionCacheVersion;
  const pending=(async()=>{
   let entries;
   if(typeof store.distinctValues==='function'){
    const values=new Map();
    for(const raw of await store.distinctValues('productivity',productivitySuggestionFields)){
     const value=trim(raw);if(value&&!values.has(value.toLowerCase()))values.set(value.toLowerCase(),value);
    }
    entries=[...values].map(([lower,value])=>({lower,value}));
   }else{
    const values=new Map();
    for await(const row of scanRows('productivity',[],productivitySuggestionFields))for(const field of productivitySuggestionFields){
     const value=trim(row[field]);if(value&&!values.has(value.toLowerCase()))values.set(value.toLowerCase(),value);
    }
    entries=[...values].map(([lower,value])=>({lower,value}));
   }
   const prefix=new Map(),contains=new Map();
   entries.sort((a,b)=>a.value.localeCompare(b.value,undefined,{sensitivity:'base'}));
   for(const entry of entries){
    const firstTwo=entry.lower.slice(0,2),prefixValues=prefix.get(firstTwo)||[];
    prefixValues.push(entry);prefix.set(firstTwo,prefixValues);
    const grams=new Set();
    for(let index=0;index<entry.lower.length-1;index++)grams.add(entry.lower.slice(index,index+2));
    for(const gram of grams){const candidates=contains.get(gram)||[];candidates.push(entry);contains.set(gram,candidates);}
   }
   const index={prefix,contains};
   if(version===productivitySuggestionCacheVersion){
    productivitySuggestionCache=index;
    productivitySuggestionCacheAt=Date.now();
   }
   return index;
  })();
  productivitySuggestionCachePromise=pending;
  const clearPending=()=>{if(productivitySuggestionCachePromise===pending)productivitySuggestionCachePromise=null;};
  pending.then(clearPending,error=>{
   clearPending();
   console.warn('Productivity suggestion index refresh failed.',error.code||error.name);
  });
 }
 // Suggestions are advisory: keep the previous index responsive while a timed
 // refresh runs, rather than blocking typing on another historical scan.
 return cached||productivitySuggestionCachePromise;
}
export async function warmProductivitySuggestions(){
 if(typeof store.distinctValues==='function'){
  const pending=[loadProductivitySuggestionIndex()];
  if(typeof store.distinctRows==='function')pending.push(loadOperatorProductivityEmployees(),loadGrActivitySuggestionIdentities());
  await Promise.all(pending);
 }
}
let grSuggestionCache=null,grSuggestionPending=null,grSuggestionVersion=0;
function invalidateGrActivitySuggestionCache(){grSuggestionCache=null;grSuggestionPending=null;grSuggestionVersion++;}
function invalidateOperatorProductivityEmployeeCache(){operatorProductivityEmployeeCache=null;operatorProductivityEmployeeCacheAt=0;operatorProductivityEmployeeCacheVersion++;operatorProductivityDashboardCache.clear();movementProductivityReportCache.clear();invalidateGrActivitySuggestionCache();}
async function* suggestionIdentities(collection,fields){
 if(typeof store.distinctRows==='function')yield* await store.distinctRows(collection,fields);
 else yield* scanRows(collection,[],fields);
}
async function loadGrActivitySuggestionIdentities(){
 const cached=grSuggestionCache;
 if(cached&&Date.now()-cached.at<PRODUCTIVITY_SUGGESTION_CACHE_MS)return cached;
 if(!grSuggestionPending){
  const version=grSuggestionVersion;
  const pending=(async()=>{
   const names=new Set(),users=new Set();
   for await(const row of suggestionIdentities('gr_activity',['operator_name','user_name'])){
    const name=trim(row.operator_name).toLowerCase(),user=trim(row.user_name).toLowerCase();
    if(name)names.add(name);if(user)users.add(user);
   }
   const result={names,users,at:Date.now()};
   if(version===grSuggestionVersion)grSuggestionCache=result;
   return {version,result};
  })();
  grSuggestionPending=pending;
  const clear=()=>{if(grSuggestionPending===pending)grSuggestionPending=null;};
  pending.then(clear,error=>{clear();console.warn('GR suggestion identity refresh failed.',error.code||error.name);});
 }
 if(cached)return cached;
 const pending=grSuggestionPending;
 try{
  const loaded=await pending;
  if(loaded.version!==grSuggestionVersion){
   if(grSuggestionPending===pending)grSuggestionPending=null;
   return loadGrActivitySuggestionIdentities();
  }
  return loaded.result;
 }finally{if(grSuggestionPending===pending)grSuggestionPending=null;}
}
async function loadOperatorProductivityEmployees(){
 const cached=operatorProductivityEmployeeCache;
 if(cached&&Date.now()-operatorProductivityEmployeeCacheAt<PRODUCTIVITY_SUGGESTION_CACHE_MS)return cached;
 if(!operatorProductivityEmployeeCachePromise){
  const version=operatorProductivityEmployeeCacheVersion;
  const pending=(async()=>{
   const byNumber=new Map();
   for await(const row of suggestionIdentities('productivity',['employee_number','employee_name'])){
    const number=trim(row.employee_number),key=number.toLowerCase();
    if(!number)continue;
    const name=trim(row.employee_name);
    if(!byNumber.has(key))byNumber.set(key,{number,name});
    else if(!byNumber.get(key).name&&name)byNumber.get(key).name=name;
   }
   const employees=[...byNumber.values()];
   if(version===operatorProductivityEmployeeCacheVersion){
    operatorProductivityEmployeeCache=employees;
    operatorProductivityEmployeeCacheAt=Date.now();
   }
   return {version,employees};
  })();
  operatorProductivityEmployeeCachePromise=pending;
  const clear=()=>{if(operatorProductivityEmployeeCachePromise===pending)operatorProductivityEmployeeCachePromise=null;};
  pending.then(clear,error=>{clear();console.warn('Operator suggestion identity refresh failed.',error.code||error.name);});
 }
 if(cached)return cached;
 const pending=operatorProductivityEmployeeCachePromise;
 try{
  const result=await pending;
  if(result.version!==operatorProductivityEmployeeCacheVersion){
   if(operatorProductivityEmployeeCachePromise===pending)operatorProductivityEmployeeCachePromise=null;
   return loadOperatorProductivityEmployees();
  }
  return result.employees;
 }finally{
  if(operatorProductivityEmployeeCachePromise===pending)operatorProductivityEmployeeCachePromise=null;
 }
}
const productivitySearchFields=['employee_number','employee_name','movement_id','movement_type','action','description','from_location','to_location','lpn'];
const productivitySuggestionFields=['employee_number','employee_name','movement_id','movement_type','action','from_location','to_location','lpn'];
function productivityValues(item){
 const text=(value,max,label,required=false)=>{const result=trim(value);if(required&&!result)throw appError(label+' is required.');if(result.length>max)throw appError(label+' is too long.');return result;};
 const activity_time=text(item.time,80,'Time',true);
 return {activity_time,activity_date:normalizeDateText(activity_time),employee_number:text(item.employeeNumber,80,'User Name',true).toUpperCase(),employee_name:text(item.employeeName,160,'Operator',true),movement_id:text(item.movement,100,'Movement',true),movement_type:text(item.movementType,100,'Movement Type',true),action:text(item.action,100,'Action',true),description:text(item.description,2000,'Description'),product_code:text(item.productCode,100,'Product Code'),product:text(item.product,300,'Product'),from_location:text(item.fromLocation,120,'From Location'),to_location:text(item.toLocation,120,'To Location'),lpn:text(item.lpn,120,'Lpn'),qty_to_move:productivityNumber(item.qtyToMove,'Qty To Move'),qty_moved:productivityNumber(item.qtyMoved,'Qty Moved')};
}
async function insertManyIgnore(tx,collection,records){
 if(typeof tx.insertManyIgnore==='function')return tx.insertManyIgnore(collection,records);
 const existing=await Promise.all(records.map(record=>tx.getDoc(collection,String(record.id))));
 const fresh=records.filter((_,index)=>!existing[index]);
 for(const record of fresh)await tx.setDoc(collection,String(record.id),record);
 const inserted=fresh.map(record=>String(record.id));
 return inserted;
}
function importBatchIdentity(account,type,batchId,items){
 if(batchId===undefined||batchId===null||batchId==='')return null;
 if(typeof batchId!=='string'||batchId.length>160||!/^[A-Za-z0-9:_-]+$/.test(batchId))throw appError('The import batch could not be identified.');
 return {id:createHash('sha256').update(`${account.username}\u001f${type}\u001f${batchId}`).digest('hex'),type,payloadHash:createHash('sha256').update(JSON.stringify(items)).digest('hex')};
}
function importBatchResult(row,identity){
 if(row.import_type!==identity.type||row.payload_hash!==identity.payloadHash)throw appError('This import batch ID was already used for different rows.',409);
 if(!row.result_json)throw appError('This import batch is still being processed. Retry it shortly.',503);
 return JSON.parse(row.result_json);
}
async function commitImportBatch(identity,writeRecords){
 if(!identity)return store.transaction(writeRecords);
 const prior=await byId('import_batches',identity.id);
 if(prior)return importBatchResult(prior,identity);
 const createdAt=nowIso();
 return store.transaction(async tx=>{
  const ledgerRow={id:identity.id,import_type:identity.type,payload_hash:identity.payloadHash,result_json:null,created_at:createdAt};
  if(typeof tx.insertManyIgnore==='function'){
   const inserted=await tx.insertManyIgnore('import_batches',[ledgerRow]);
   if(!inserted.includes(identity.id)){
    const existing=await tx.getDoc('import_batches',identity.id);
    if(!existing)throw appError('The import batch could not be verified. Retry it shortly.',503);
    return importBatchResult(existing,identity);
   }
  }else{
   const existing=await tx.getDoc('import_batches',identity.id);
   if(existing)return importBatchResult(existing,identity);
  }
  const result=await writeRecords(tx);
  await tx.setDoc('import_batches',identity.id,{id:identity.id,import_type:identity.type,payload_hash:identity.payloadHash,result_json:JSON.stringify(result),created_at:createdAt});
  return result;
 });
}
export async function svcImportProductivity(actor,items,batchId){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 if(!Array.isArray(items)||!items.length)throw appError('The spreadsheet has no productivity rows.');
 if(items.length>1000)throw appError('Upload up to 1,000 productivity rows per batch.');
 const identity=importBatchIdentity(account,'productivity',batchId,items);
 if(identity){const prior=await byId('import_batches',identity.id);if(prior)return importBatchResult(prior,identity);}
 await ensureProductivityDedupeIndex();
   const employeeRows=await rows('employees'),byUsername=new Map(employeeRows.map(employee=>[trim(employee.username).toUpperCase(),employee])),byEmployeeNumber=new Map(employeeRows.map(employee=>[trim(employee.employee_number).toUpperCase(),employee]));
  let usernamesChanged=false;
 const result={created:0,duplicates:0,employeesCreated:0,errorCount:0,errors:[]},records=[],seen=new Set();
 for(const item of items)try{
    const data=productivityValues(item),username=data.employee_number;
    let existing=byUsername.get(username);
    if(existing){
     data.employee_number=trim(existing.employee_number).toUpperCase();
     data.employee_name=trim(existing.employee_name);
    }
   let dedupe_hash=productivityFingerprint(data);
  if(seen.has(dedupe_hash)){result.duplicates++;continue;}
   if(!existing){
     const employeeWithNumber=byEmployeeNumber.get(username);
     if(employeeWithNumber&&trim(employeeWithNumber.username).toUpperCase()!==username){
      const oldUsername=trim(employeeWithNumber.username);
      existing=await renameEmployeeUsernameFromProductivityImport(employeeWithNumber,username);
      byUsername.delete(oldUsername.toUpperCase());
      byUsername.set(username,existing);
      usernamesChanged=true;
     }else{
      await createEmployeeRecord(account,{employeeNumber:username,username,employeeName:data.employee_name,role:ROLE.NORMAL_USER},true);
       existing=await byId('employees',username);
      if(!existing)throw appError('The employee record could not be verified after creation.');
       byUsername.set(username,existing);byEmployeeNumber.set(username,existing);result.employeesCreated++;
     }
      data.employee_number=trim(existing.employee_number).toUpperCase();
     data.employee_name=trim(existing.employee_name);
     dedupe_hash=productivityFingerprint(data);
     if(seen.has(dedupe_hash)){result.duplicates++;continue;}
  }
  seen.add(dedupe_hash);
  records.push({id:uuid(),...data,dedupe_hash,uploaded_at:nowIso(),source_row:Number(item.row)||null});
 }catch(error){result.errorCount++;result.errors.push('Row '+(Number(item?.row)||'?')+': '+errorText(error,'Could not import productivity row.'));}
  const saved=await commitImportBatch(identity,async tx=>{
   if(records.length){
    let insertedRecords;
    if(typeof tx.insertManyIgnore==='function'){
     const insertedKeys=new Set(await tx.insertManyIgnore('productivity_import_keys',records.map(record=>({id:record.dedupe_hash,created_at:record.uploaded_at}))));
     const newRecords=records.filter(record=>insertedKeys.has(record.dedupe_hash));
     insertedRecords=await tx.insertManyIgnore('productivity',newRecords);
    }else{
     const existingKeys=await Promise.all(records.map(record=>tx.getDoc('productivity_import_keys',record.dedupe_hash)));
     const newRecords=records.filter((_,index)=>!existingKeys[index]);
     const existingRows=await Promise.all(newRecords.map(record=>tx.getDoc('productivity',record.id)));
     insertedRecords=newRecords.filter((_,index)=>!existingRows[index]).map(record=>record.id);
     const insertedKeySet=new Set(insertedRecords.map(id=>newRecords.find(record=>record.id===id).dedupe_hash));
     for(const record of records)if(insertedKeySet.has(record.dedupe_hash))await tx.setDoc('productivity_import_keys',record.dedupe_hash,{id:record.dedupe_hash,created_at:record.uploaded_at});
     for(const record of newRecords)if(insertedKeySet.has(record.dedupe_hash)&&insertedRecords.includes(record.id))await tx.setDoc('productivity',record.id,record);
    }
    result.created=insertedRecords.length;result.duplicates+=records.length-insertedRecords.length;
   }
   return result;
  });
  result.created=saved.created;result.duplicates=saved.duplicates;result.employeesCreated=saved.employeesCreated;result.errorCount=saved.errorCount;result.errors=saved.errors;
  if(result.created||usernamesChanged){invalidateProductivitySuggestionCache();invalidateOperatorProductivityEmployeeCache();}
 return result;
}
export async function svcSuggestProductivity(actor,query=''){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 query=trim(query).toLowerCase();if(query.length>120)throw appError('Search text can be up to 120 characters.');
 if(query.length<2)return [];
 const index=await loadProductivitySuggestionIndex(),starts=[],contains=[];
 for(const entry of index.prefix.get(query.slice(0,2))||[]){
  if(entry.lower.startsWith(query))starts.push(entry.value);
  if(starts.length===12)break;
 }
 if(starts.length===12)return starts;
 for(const entry of index.contains.get(query.slice(0,2))||[]){
  if(!entry.lower.startsWith(query)&&entry.lower.includes(query))contains.push(entry.value);
 }
 return starts.concat(contains.slice(0,12-starts.length));
}
export async function svcSuggestOperatorProductivityEmployees(actor,query=''){
 const account=await requireAccount(actor);requireProductivityReportAccess(account);
 query=trim(query).toLowerCase();if(query.length>80)throw appError('Employee name, number, or code can be up to 80 characters.');
 if(!query)return [];
 const [identities,employeeRows]=await Promise.all([loadOperatorProductivityEmployees(),rows('employees')]);
 const masterEmployees=new Map(employeeRows.map(row=>[trim(row.employee_number).toLowerCase(),row]));
 const employees=identities.map(employee=>{
  const master=masterEmployees.get(employee.number.toLowerCase());
  return {...employee,name:trim(master?.employee_name)||employee.name,shift:trim(master?.shift),shiftTime:trim(master?.shift_time),...(trim(master?.reporting_line)?{reportingLine:trim(master.reporting_line)}:{})};
 });
 const starts=[],contains=[];
  for(const employee of employees){
  if(!employeeAssignedToLeader(account,{reporting_line:employee.reportingLine}))continue;
  const number=employee.number.toLowerCase(),name=employee.name.toLowerCase();
  if(number.startsWith(query)||name.startsWith(query))starts.push(employee);
  else if(number.includes(query)||name.includes(query))contains.push(employee);
 }
 starts.sort((a,b)=>a.number.localeCompare(b.number,undefined,{sensitivity:'base'}));
 contains.sort((a,b)=>a.number.localeCompare(b.number,undefined,{sensitivity:'base'}));
 return starts.concat(contains).slice(0,12);
}
export async function svcSuggestGrActivityEmployees(actor,query=''){
 const account=await requireAccount(actor);requireProductivityReportAccess(account);
 query=trim(query).toLowerCase();if(query.length>80)throw appError('Employee name, number, or code can be up to 80 characters.');
 if(!query)return [];
 const [{names,users},employees]=await Promise.all([loadGrActivitySuggestionIdentities(),rows('employees')]);
 return employees.filter(row=>employeeAssignedToLeader(account,row)&&(names.has(trim(row.employee_name).toLowerCase())||users.has(trim(row.employee_number).toLowerCase())||users.has(trim(row.username).toLowerCase())))
  .map(row=>({number:trim(row.employee_number),name:trim(row.employee_name),shift:trim(row.shift),shiftTime:trim(row.shift_time)}))
  .filter(row=>row.number.toLowerCase().includes(query)||row.name.toLowerCase().includes(query))
  .sort((a,b)=>a.number.localeCompare(b.number,undefined,{sensitivity:'base'})).slice(0,12);
}
function grActivityOperatorProductivityForEmployee(employee,all,fromDate,toDate){
 const shiftTime=trim(employee.shift_time);
 if(!trim(employee.shift)||!operatorShiftRange(shiftTime))throw appError('The selected employee must have a valid assigned shift.');
 const employeeName=trim(employee.employee_name),nameKey=employeeName.toLowerCase();
 const matches=all.filter(row=>
  trim(row.operator_name).toLowerCase()===nameKey ||
  (trim(row.user_name) && [trim(employee.employee_number),trim(employee.username)].some(value=>value.toLowerCase()===trim(row.user_name).toLowerCase()))
 ).map(row=>({...row,_time:operatorActivityTime(row.activity_time)}))
  .filter(row=>row._time&&(!fromDate||row._time.date>=fromDate)&&(!toDate||row._time.date<=toDate)&&operatorInShift(row._time,shiftTime))
  .sort((a,b)=>a._time.ms-b._time.ms||String(a.id).localeCompare(String(b.id)));
 const firstByLpn=new Map(),firstByDayAndLpn=new Map();
 for(const row of matches){
  const lpn=trim(row.lpn).toLowerCase();
  if(!lpn)continue;
  if(!firstByLpn.has(lpn))firstByLpn.set(lpn,row);
  const dayKey=row._time.date+'\u0000'+lpn;
  if(!firstByDayAndLpn.has(dayKey))firstByDayAndLpn.set(dayKey,row);
 }
 const events=[...firstByLpn.values()].sort((a,b)=>a._time.ms-b._time.ms||String(a.id).localeCompare(String(b.id)));
 const dailyEvents=[...firstByDayAndLpn.values()].sort((a,b)=>a._time.ms-b._time.ms||String(a.id).localeCompare(String(b.id)));
 const hoursByType=new Map(),bayCounts=new Map(),movementDurations=new Map(),movementDurationDetails=[],movementCountDetails=[],betweenMovementDetails=[],dailyMovementCountDetails=[],dailyBetweenMovementDetails=[];
 const employeeKey=trim(employee.employee_number),addCountDetail=(event,target)=>{
  target.push({employee_number:employeeKey,employee_name:employeeName,movement_type:trim(event.activity_type)||'GR Activity',movement_id:trim(event.lpn),hour:event._time.hour,lpn:trim(event.lpn),bay:trim(event.bay)||'Unknown',activity_time:event.activity_time,activity_date:event._time.date,quantity_received:event.quantity_received});
 };
 for(const event of events){
  const type=trim(event.activity_type)||'GR Activity',hour=event._time.hour;
  let hourly=hoursByType.get(type);if(!hourly){hourly={employee_number:employeeKey,employee_name:employeeName,movement_type:type,hours:Array(24).fill(0)};hoursByType.set(type,hourly);}
  hourly.hours[hour]++;
  const bay=trim(event.bay)||'Unknown';bayCounts.set(bay,(bayCounts.get(bay)||0)+1);
  addCountDetail(event,movementCountDetails);
 }
 for(const event of dailyEvents)addCountDetail(event,dailyMovementCountDetails);
 const addInterval=(previous,next,target)=>{
  const duration=operatorShiftSecondsBetween(previous._time.ms,next._time.ms,shiftTime);
  if(duration<0)return;
  const type=trim(next.activity_type)||'GR Activity';
  target.push({employee_number:employeeKey,employee_name:employeeName,completed_at:previous.activity_time,completed_movement_type:trim(previous.activity_type),completed_movement_id:trim(previous.lpn),next_at:next.activity_time,next_action:'GR Receiving',next_movement_type:type,next_movement_id:trim(next.lpn),gap_seconds:duration});
  return {duration,type};
 };
 for(let index=1;index<events.length;index++){
  const previous=events[index-1],next=events[index],interval=addInterval(previous,next,betweenMovementDetails);
  if(!interval)continue;
  const {duration,type}=interval;
  let group=movementDurations.get(type);if(!group){group={employee_number:employeeKey,employee_name:employeeName,movement_type:type,count:0,total_seconds:0};movementDurations.set(type,group);}
  group.count++;group.total_seconds+=duration;
  movementDurationDetails.push({employee_number:employeeKey,employee_name:employeeName,movement_type:type,movement_id:trim(next.lpn),start_at:previous.activity_time,end_at:next.activity_time,duration_seconds:duration,from_location:'',to_location:trim(next.bay),lpn:trim(next.lpn),qty_moved:''});
 }
 const dailyEventsByDate=new Map();
 for(const event of dailyEvents){
  let day=dailyEventsByDate.get(event._time.date);
  if(!day)dailyEventsByDate.set(event._time.date,day=[]);
  day.push(event);
 }
 for(const day of dailyEventsByDate.values())for(let index=1;index<day.length;index++)addInterval(day[index-1],day[index],dailyBetweenMovementDetails);
 const betweenMovements=[{employee_number:employeeKey,employee_name:employeeName,count:betweenMovementDetails.length,average_seconds:betweenMovementDetails.length?betweenMovementDetails.reduce((sum,row)=>sum+row.gap_seconds,0)/betweenMovementDetails.length:0}];
 return {hourlyCounts:[...hoursByType.values()],movementDurations:[...movementDurations.values()].map(({total_seconds,...row})=>({...row,average_seconds:row.count?total_seconds/row.count:null})),movementDurationDetails,movementCountDetails,dailyMovementCountDetails,operatorTargets:[],operatorTargetHourlyRows:[],betweenMovements,betweenMovementDetails,dailyBetweenMovementDetails,bayCounts:[...bayCounts].map(([bay,count])=>({bay,count})).sort((a,b)=>b.count-a.count||a.bay.localeCompare(b.bay))};
}
export async function svcGrActivityOperatorProductivity(actor,from='',to='',employeeNumber=''){
 const account=await requireAccount(actor);requireProductivityReportAccess(account);
 const fromDate=from?normalizeDateText(from):'',toDate=to?normalizeDateText(to):'';
 if(from&&!fromDate)throw appError('Choose a valid From date.');
 if(to&&!toDate)throw appError('Choose a valid To date.');
 if(fromDate&&toDate&&fromDate>toDate)throw appError('The From date must be on or before the To date.');
 employeeNumber=trim(employeeNumber);
 if(!employeeNumber)throw appError('Select an employee before loading GR Activity data.');
 const employee=(await rows('employees')).find(row=>trim(row.employee_number).toLowerCase()===employeeNumber.toLowerCase());
 if(!employee)throw appError('The selected employee could not be found.');
 if(!employeeAssignedToLeader(account,employee))throw appError('You can only view employees assigned to you.',403);
 const report=grActivityOperatorProductivityForEmployee(employee,await rows('gr_activity'),fromDate,toDate);
 return {from:fromDate,to:toDate,...report};
}
export async function svcGrActivityProductivityReport(actor,shiftDate='',filters={}){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 const date=shiftDate?normalizeDateText(shiftDate):'';
 if(!date)throw appError('Choose a valid shift date.');
 const startHour=Number(filters?.startHour??0),endHour=Number(filters?.endHour??23);
 if(!Number.isInteger(startHour)||!Number.isInteger(endHour)||startHour<0||endHour>23||startHour>endHour)throw appError('Choose a valid hour range from 0 to 23.');
 const leader=trim(filters?.teamLeader),shiftType=trim(filters?.shiftType);
 const fromDate=new Date(Date.parse(date+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
 const [employeeRows,activityRows]=await Promise.all([rows('employees'),rows('gr_activity')]);
 const operatorsByNumber=new Map(),dailyCounts=new Map();
 const redGapsByHour=Array.from({length:24},()=>({count:0,seconds:0}));
 const byOperatorName=new Map(),byUserName=new Map();
 const addIndexedRow=(index,key,row)=>{
  if(!key)return;
  let group=index.get(key);
  if(!group)index.set(key,group=[]);
  group.push(row);
 };
 for(const row of activityRows){
  addIndexedRow(byOperatorName,trim(row.operator_name).toLowerCase(),row);
  addIndexedRow(byUserName,trim(row.user_name).toLowerCase(),row);
 }
 for(const employee of employeeRows){
  if(!trim(employee.shift)||!operatorShiftRange(trim(employee.shift_time)))continue;
  if(leader&&String(employee.reporting_line||'')!==leader)continue;
  if(shiftType&&String(employee.shift||'')!==shiftType)continue;
  const employeeRowsForActivity=new Set([
   ...(byOperatorName.get(trim(employee.employee_name).toLowerCase())||[]),
   ...(byUserName.get(trim(employee.employee_number).toLowerCase())||[]),
   ...(byUserName.get(trim(employee.username).toLowerCase())||[])
  ]);
  const report=grActivityOperatorProductivityForEmployee(employee,[...employeeRowsForActivity],fromDate,date);
  for(const detail of report.dailyMovementCountDetails){
   if(detail.hour<startHour||detail.hour>endHour)continue;
   const day=detail.activity_date;
   dailyCounts.set(day,(dailyCounts.get(day)||0)+1);
   if(day!==date)continue;
   const employeeNumber=String(detail.employee_number);
   let operator=operatorsByNumber.get(employeeNumber);
   if(!operator){
    operator={employeeNumber,operatorName:detail.employee_name||employeeNumber,hours:Array.from({length:24},()=>({count:0,qty:0})),totalCount:0,totalQty:0,idealHours:Array.from({length:24},()=>({count:0,seconds:0}))};
    operatorsByNumber.set(employeeNumber,operator);
   }
   const qty=Number(String(detail.quantity_received??'').replace(/,/g,''))||0,hour=detail.hour;
   operator.hours[hour].count++;
   operator.hours[hour].qty+=qty;
   operator.totalCount++;
   operator.totalQty+=qty;
  }
  for(const detail of report.dailyBetweenMovementDetails){
   const gapStart=operatorActivityTime(detail.completed_at);
   const gapSeconds=Number(detail.gap_seconds)||0;
   if(!gapStart||gapStart.date!==date||gapStart.hour<startHour||gapStart.hour>endHour||gapSeconds<=600)continue;
   const employeeNumber=String(detail.employee_number);
   let operator=operatorsByNumber.get(employeeNumber);
   if(!operator){
    operator={employeeNumber,operatorName:detail.employee_name||employeeNumber,hours:Array.from({length:24},()=>({count:0,qty:0})),totalCount:0,totalQty:0,idealHours:Array.from({length:24},()=>({count:0,seconds:0}))};
    operatorsByNumber.set(employeeNumber,operator);
   }
   operator.idealHours[gapStart.hour].count++;
   operator.idealHours[gapStart.hour].seconds+=gapSeconds;
   redGapsByHour[gapStart.hour].count++;
   redGapsByHour[gapStart.hour].seconds+=gapSeconds;
  }
 }
 const operators=[...operatorsByNumber.values()].sort((a,b)=>a.operatorName.localeCompare(b.operatorName)||a.employeeNumber.localeCompare(b.employeeNumber));
 const hourTotals=Array.from({length:24},(_,hour)=>operators.reduce((total,operator)=>({count:total.count+operator.hours[hour].count,qty:total.qty+operator.hours[hour].qty}),{count:0,qty:0}));
 const idealTimeByHour=redGapsByHour.map(row=>row.seconds);
 const idealTimeByOperator=operators.map(({idealHours,...operator})=>({...operator,hours:idealHours}));
 const daily=Array.from({length:8},(_,index)=>{
  const day=new Date(Date.parse(fromDate+'T00:00:00Z')+index*86400000).toISOString().slice(0,10);
  return {date:day,count:dailyCounts.get(day)||0};
 });
 return {shiftDate:date,fromDate,operators,hourTotals,daily,idealTimeByHour,idealTimeByOperator};
}
export async function svcSearchProductivity(actor,query='',from='',to='',page=0){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 query=trim(query).toLowerCase();if(query.length>120)throw appError('Search text can be up to 120 characters.');
 const fromDate=from?normalizeDateText(from):'',toDate=to?normalizeDateText(to):'';
 if(from&&!fromDate)throw appError('Choose a valid From date.');
 if(to&&!toDate)throw appError('Choose a valid To date.');
 if(fromDate&&toDate&&fromDate>toDate)throw appError('The From date must be on or before the To date.');
 if(!Number.isSafeInteger(page)||page<0)throw appError('Choose a valid results page.');
 const limit=100;
 return searchPage('productivity',{query,searchFields:productivitySearchFields,fromDate,toDate,page,limit,deriveActivityDate:true});
}
function grActivityValues(item){
 const text=(value,max,label,required=false)=>{const result=trim(value);if(required&&!result)throw appError(label+' is required.');if(result.length>max)throw appError(label+' is too long.');return result;};
 const activity_time=text(item.time,80,'Date',true),activity_date=normalizeDateText(activity_time);
 if(!activity_date)throw appError('Date must contain a valid date.');
 return {activity_time,activity_date,activity_type:text(item.type,120,'Type',true),booking:text(item.booking,120,'Booking'),product_code:text(item.productCode,160,'Product Code'),product:text(item.product,500,'Product'),bay:text(item.bay,120,'Bay'),user_name:text(item.userName,160,'User'),operator_name:text(item.operatorName,160,'Operator'),booking_line_no:text(item.bookingLineNo,120,'Booking Line No.'),quantity_booked:text(item.quantityBooked,80,'Quantity Booked'),quantity_received:text(item.quantityReceived,80,'Quantity Received'),lpn:text(item.lpn,160,'LPN')};
}
const grActivitySearchFields=['activity_time','activity_type','booking','product_code','product','bay','user_name','operator_name','booking_line_no','quantity_booked','quantity_received','lpn'];
export async function svcImportGrActivity(actor,items,batchId){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 if(!Array.isArray(items)||!items.length)throw appError('The spreadsheet has no GR Activity rows.');
 if(items.length>1000)throw appError('Upload up to 1,000 GR Activity rows per batch.');
 const identity=importBatchIdentity(account,'gr_activity',batchId,items);
 if(identity){const prior=await byId('import_batches',identity.id);if(prior)return importBatchResult(prior,identity);}
 const result={created:0,duplicates:0,errorCount:0,errors:[]},records=[],seen=new Set(),uploadedAt=nowIso();
 for(const item of items)try{
  const data=grActivityValues(item),id=createHash('sha256').update(JSON.stringify(grActivitySearchFields.map(field=>data[field]))).digest('hex');
  if(seen.has(id)){result.duplicates++;continue;}
  seen.add(id);records.push({id,...data,uploaded_at:uploadedAt,source_row:Number(item.row)||null});
 }catch(error){result.errorCount++;result.errors.push('Row '+(Number(item?.row)||'?')+': '+errorText(error,'Could not import GR Activity row.'));}
  const saved=await commitImportBatch(identity,async tx=>{
   if(records.length){
    const inserted=await insertManyIgnore(tx,'gr_activity',records);
     result.created=inserted.length;result.duplicates+=records.length-inserted.length;
   }
   return result;
  });
  if(saved.created)invalidateGrActivitySuggestionCache();
  return saved;
}
export async function svcSearchGrActivity(actor,query='',from='',to='',page=0){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 query=trim(query).toLowerCase();if(query.length>120)throw appError('Search text can be up to 120 characters.');
 const fromDate=from?normalizeDateText(from):'',toDate=to?normalizeDateText(to):'';
 if(from&&!fromDate)throw appError('Choose a valid From date.');
 if(to&&!toDate)throw appError('Choose a valid To date.');
 if(fromDate&&toDate&&fromDate>toDate)throw appError('The From date must be on or before the To date.');
 if(!Number.isSafeInteger(page)||page<0)throw appError('Choose a valid results page.');
 const limit=100;
 return searchPage('gr_activity',{query,searchFields:grActivitySearchFields,fromDate,toDate,page,limit});
}
function operatorActivityTime(value){
 const date=normalizeDateText(value),time=/(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(value||''));
 if(!date||!time)return null;
 const [year,month,day]=date.split('-').map(Number),hour=Number(time[1]),minute=Number(time[2]),second=Number(time[3]||0);
 if(hour>23||minute>59||second>59)return null;
 return {date,hour,minuteOfDay:hour*60+minute,ms:Date.UTC(year,month-1,day,hour,minute,second)};
}
function operatorDateTime(date,minuteOfDay=0){
 const [year,month,day]=date.split('-').map(Number);
 return Date.UTC(year,month-1,day,Math.floor(minuteOfDay/60),minuteOfDay%60);
}
function productivityDashboardDateTimeWindow(from,to){
 const fromHasTime=String(from||'').includes('T'),toHasTime=String(to||'').includes('T');
 if(!fromHasTime&&!toHasTime)return null;
 if(!fromHasTime||!toHasTime)throw appError('Choose both a From and To date and time.');
 const parse=(value,label)=>{
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value));
  if(!match)throw appError('Choose a valid '+label+' date and time.');
  const [,year,month,day,hour,minute]=match.map(Number);
  const date=new Date(Date.UTC(year,month-1,day,hour,minute));
  if(date.toISOString().slice(0,16)!==value)throw appError('Choose a valid '+label+' date and time.');
  return {date:value.slice(0,10),milliseconds:date.getTime()};
 };
 const start=parse(from,'From'),end=parse(to,'To');
 if(start.milliseconds>end.milliseconds)throw appError('The From date and time must be on or before the To date and time.');
 return {from:from,to:to,fromDate:start.date,toDate:end.date,fromMs:start.milliseconds,toExclusiveMs:end.milliseconds+60000};
}
function operatorNextDate(date){
 return new Date(operatorDateTime(date)+86400000).toISOString().slice(0,10);
}
function operatorShiftRange(shiftTime){
 const match=/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(trim(shiftTime));
 if(!match)return null;
 return {start:Number(match[1])*60+Number(match[2]),end:Number(match[3])*60+Number(match[4])};
}
function operatorShiftHours(shiftTime){
 const range=operatorShiftRange(shiftTime);
 if(!range)return [];
 if(range.start===range.end)return Array.from({length:24},(_,hour)=>hour);
 const duration=(range.end-range.start+1440)%1440,hours=[],seen=new Set();
 for(let minute=0;minute<duration;minute++){
  const hour=Math.floor((range.start+minute)/60)%24;
  if(!seen.has(hour)){seen.add(hour);hours.push(hour);}
 }
 return hours;
}
function operatorInShift(time,shiftTime){
 const range=operatorShiftRange(shiftTime);
 if(!range||range.start===range.end)return true;
 return range.start<range.end
  ?time.minuteOfDay>=range.start&&time.minuteOfDay<range.end
  :time.minuteOfDay>=range.start||time.minuteOfDay<range.end;
}
function operatorShiftSecondsBetween(startMs,endMs,shiftTime){
 const range=operatorShiftRange(shiftTime);
 if(!range||range.start===range.end)return (endMs-startMs)/1000;
 const dayMs=86400000,firstDay=Math.floor(startMs/dayMs)*dayMs-dayMs,lastDay=Math.floor(endMs/dayMs)*dayMs;
 let overlapMs=0;
 for(let day=firstDay;day<=lastDay;day+=dayMs){
  const shiftStart=day+range.start*60000;
  const shiftEnd=day+(range.end<=range.start?range.end+1440:range.end)*60000;
  overlapMs+=Math.max(0,Math.min(endMs,shiftEnd)-Math.max(startMs,shiftStart));
 }
 return overlapMs/1000;
}
const PRODUCTIVITY_MOVEMENT_COUNT_ACTIONS={
 'put away':new Set(['MovementPartMoved','MovementParked','MovementCompleted']),
 'replenishment':new Set(['MovementCompleted']),
 'shu consolidation':new Set(['MovementCompleted']),
 'transfer':new Set(['MovementPartMoved','MovementParked','MovementCompleted'])
};
export async function svcOperatorProductivity(actor,from='',to='',employeeQuery=''){
 return calculateOperatorProductivity(actor,from,to,employeeQuery,false);
}
async function calculateOperatorProductivity(actor,from,to,employeeQuery,dashboardOnly){
 const account=await requireAccount(actor);requireProductivityReportAccess(account);
  const eventWindow=dashboardOnly?productivityDashboardDateTimeWindow(from,to):null;
  const fromDate=eventWindow?eventWindow.fromDate:(from?normalizeDateText(from):''),toDate=eventWindow?eventWindow.toDate:(to?normalizeDateText(to):'');
 if(from&&!fromDate)throw appError('Choose a valid From date.');
 if(to&&!toDate)throw appError('Choose a valid To date.');
 if(fromDate&&toDate&&fromDate>toDate)throw appError('The From date must be on or before the To date.');
 employeeQuery=trim(employeeQuery).toLowerCase();
    const allEmployees=employeeQuery==='*';
   if(!employeeQuery)throw appError('Select an employee before loading productivity data.');
   if(!allEmployees)employeeQuery=employeeQuery.toLowerCase();
 if(employeeQuery.length>80)throw appError('Employee name, number, or code can be up to 80 characters.');
 const terminalActions={
   'put away':new Set(['MovementPartMoved','MovementParked','MovementCompleted']),
  'replenishment':new Set(['MovementParked','MovementPalletSplit','MovementCompleted']),
  'shu consolidation':new Set(['MovementCompleted']),
   'transfer':new Set(['MovementPartMoved','MovementParked','MovementCompleted'])
 };
   const movementCountActions=PRODUCTIVITY_MOVEMENT_COUNT_ACTIONS;
   const employeeRows=await rows('employees');
   const employeeByNumber=new Map(employeeRows.map(employee=>[String(employee.employee_number).toLowerCase(),employee]));
   const employeeShifts=new Map(employeeRows.map(employee=>[String(employee.employee_number),nz(employee.shift_time)]));
   if(account.role===ROLE.TEAM_LEADER){
    if(allEmployees)throw appError('Team leaders can only view employees assigned to them.',403);
    const selected=employeeByNumber.get(employeeQuery);
    if(!selected||!employeeAssignedToLeader(account,selected))throw appError('You can only view employees assigned to you.',403);
   }
   const selectedEmployeeNumber=allEmployees?'':[...employeeShifts.keys()].find(number=>number.toLowerCase()===employeeQuery);
   const detailFields=dashboardOnly?[]:['from_location','to_location','lpn','qty_moved'];
   const eventFields=['id','activity_time','employee_number','employee_name','movement_id','movement_type','action',...detailFields];
   // Keep every historical event for relevant movement identities, plus their
   // complete timestamp groups. Gaps require both endpoints inside the report
   // window; the following calendar day covers overnight shift endings.
   const productivityRows=dashboardOnly&&fromDate&&toDate&&typeof store.scanProductivityContext==='function'
    ?store.scanProductivityContext(fromDate,operatorNextDate(toDate),eventFields)
    :scanRows('productivity',selectedEmployeeNumber
     ?[['employee_number','==',selectedEmployeeNumber]]:[],
     eventFields);
  const identity=row=>String(row.employee_number)+'\u0000'+String(row.movement_id)+'\u0000'+String(row.movement_type||'').toLowerCase();
  const employeeIdentity=row=>String(row.employee_number);
  const events=chronologicalEvents(productivityRows,raw=>{
     const row={...raw,_time:operatorActivityTime(raw.activity_time)};
     if(!row._time||!row.employee_number||!row.movement_id||(!allEmployees&&!String(row.employee_number).toLowerCase().includes(employeeQuery)&&!String(row.employee_name||'').toLowerCase().includes(employeeQuery)))return false;
     if(allEmployees)return row;
     const shiftTime=employeeShifts.get(String(row.employee_number)),shift=operatorShiftRange(shiftTime);
     return (!shiftTime||!shift||shift.start<=shift.end||operatorInShift(row._time,shiftTime))?row:null;
    },(a,b)=>{
    const timeOrder=a._time.ms-b._time.ms;
    if(timeOrder)return timeOrder;
    const aAction=String(a.action||''),bAction=String(b.action||'');
    const aIdentity=identity(a),bIdentity=identity(b);
    const aStarts=aAction==='MovementStarted',bStarts=bAction==='MovementStarted';
    if(aStarts!==bStarts)return aIdentity===bIdentity?(aStarts?-1:1):(aStarts?1:-1);
    return String(a.id).localeCompare(String(b.id));
   });
  const inRange=event=>{
    if(eventWindow)return event._time.ms>=eventWindow.fromMs&&event._time.ms<eventWindow.toExclusiveMs;
   const date=event._time.date;
   return (!fromDate||date>=fromDate)&&(!toDate||date<=toDate);
  };
  const inGapRange=event=>{
    if(eventWindow)return event._time.ms>=eventWindow.fromMs&&event._time.ms<eventWindow.toExclusiveMs;
   const shift=operatorShiftRange(employeeShifts.get(String(event.employee_number)));
   if(shift&&shift.start>shift.end){
    const start=fromDate?operatorDateTime(fromDate,shift.start):-Infinity;
    const end=toDate?operatorDateTime(operatorNextDate(toDate),shift.end):Infinity;
    return event._time.ms>=start&&event._time.ms<end;
   }
   const date=event._time.date;
   return (!fromDate||date>=fromDate)&&(!toDate||date<=toDate);
  };
  const isGapShiftEvent=event=>{
   const shiftTime=employeeShifts.get(String(event.employee_number));
   return !allEmployees||!shiftTime||operatorInShift(event._time,shiftTime);
  };
   const pending=new Map(),movementGroups=new Map(),movementDurationDetails=[],movementCountDetails=[],hourlyGroups=new Map(),lastMovementEnd=new Map(),lastShuCompleted=new Map(),gapGroups=new Map(),betweenMovementDetails=[],countedShu=new Set(),countedTerminals=new Set();
  const getGroup=(map,key,row)=>{let item=map.get(key);if(!item){item={employee_number:row.employee_number,employee_name:row.employee_name||'',movement_type:row.movement_type||'',count:0,duration_count:0,total_seconds:0};map.set(key,item);}return item;};
   const addHourlyMovementCount=(event,type,employee)=>{
   if(!inRange(event))return;
   if(!dashboardOnly)getGroup(movementGroups,employee+'\u0000'+type,event).count++;
    if(!dashboardOnly)movementCountDetails.push({
     employee_number:event.employee_number,
     employee_name:event.employee_name||'',
     movement_type:event.movement_type||'',
     movement_id:event.movement_id||'',
      hour:event._time.hour,
     from_location:event.from_location||'',
     to_location:event.to_location||''
    });
   let hourly=hourlyGroups.get(employee+'\u0000'+type);
   if(!hourly){hourly={employee_number:event.employee_number,employee_name:event.employee_name||'',movement_type:event.movement_type||'',hours:Array(24).fill(0)};hourlyGroups.set(employee+'\u0000'+type,hourly);}
   hourly.hours[event._time.hour]++;
  };
   const addMovementCount=(event,key,type,employee)=>{
    if(countedTerminals.has(key))return;
    countedTerminals.add(key);
    addHourlyMovementCount(event,type,employee);
   };
 const addBetweenMovementDetail=(previous,next)=>{
      if(!inGapRange(previous)||!inGapRange(next)||!isGapShiftEvent(previous)||!isGapShiftEvent(next))return;
   const shiftTime=employeeShifts.get(String(next.employee_number));
    const elapsedSeconds=(next._time.ms-previous._time.ms)/1000;
    const gapSeconds=operatorShiftSecondsBetween(previous._time.ms,next._time.ms,shiftTime);
    if(gapSeconds<0||(shiftTime&&elapsedSeconds>0&&gapSeconds===0))return;
   if(!dashboardOnly){
    const employee=employeeIdentity(next),group=getGroup(gapGroups,employee,next);
    group.count++;group.total_seconds+=gapSeconds;
   }
  betweenMovementDetails.push(dashboardOnly?{
   employee_number:next.employee_number,employee_name:next.employee_name||'',
   completed_at:previous.activity_time||'',gap_seconds:gapSeconds
  }:{
   employee_number:next.employee_number,
   employee_name:next.employee_name||'',
   completed_at:previous.activity_time||'',
   completed_movement_type:previous.movement_type||'',
   completed_movement_id:previous.movement_id||'',
   next_at:next.activity_time||'',
   next_action:String(next.action||''),
   next_movement_type:next.movement_type||'',
   next_movement_id:next.movement_id||'',
   gap_seconds:gapSeconds
  });
 };
 for await(const event of events){
  const action=String(event.action||''),type=String(event.movement_type||'').trim().toLowerCase(),typeTerminals=terminalActions[type],employee=employeeIdentity(event),key=identity(event);
   const shiftTime=employeeShifts.get(String(event.employee_number));
   if(!allEmployees&&shiftTime&&!operatorInShift(event._time,shiftTime)){
    if(!inRange(event))continue;
    if(action==='MovementStarted'){
     if(type!=='shu consolidation')countedTerminals.delete(key);
    }else if(type==='shu consolidation'&&action==='MovementCompleted'){
     const completedKey=key+'\u0000'+event._time.ms;
     if(!countedShu.has(completedKey)){
      countedShu.add(completedKey);
      addHourlyMovementCount(event,type,employee);
     }
     }else if(movementCountActions[type]?.has(action)){
     addMovementCount(event,key,type,employee);
    }
    continue;
   }
  if(action==='MovementStarted'){
    if(type!=='shu consolidation'){
       countedTerminals.delete(key);
      const betweenPrevious=isGapShiftEvent(event)?lastMovementEnd.get(employee)||null:null;
     if(typeTerminals)pending.set(key,{event,betweenPrevious});
    }
   continue;
  }
    if(action==='MovementCancelled'||action==='MovementAbandoned'){
    const cancelledMovement=pending.get(key);
     countedTerminals.add(key);
    if(cancelledMovement){
     pending.delete(key);
       if(cancelledMovement.betweenPrevious&&inGapRange(event)&&isGapShiftEvent(event))addBetweenMovementDetail(cancelledMovement.betweenPrevious,cancelledMovement.event);
      if(isGapShiftEvent(event)&&isGapShiftEvent(cancelledMovement.event))lastMovementEnd.set(employee,event);
    }
    continue;
   }
   if(!typeTerminals||!typeTerminals.has(action))continue;
     if(type!=='shu consolidation'&&movementCountActions[type]?.has(action))addMovementCount(event,key,type,employee);
  const isShu=type==='shu consolidation';
  if(isShu&&action==='MovementCompleted'){
   pending.delete(key);
   const completedKey=key+'\u0000'+event._time.ms;
   if(!countedShu.has(completedKey)){
    countedShu.add(completedKey);
    const previous=lastShuCompleted.get(employee);
     const previousMovementEnd=lastMovementEnd.get(employee);
      // SHU duration intervals belong to the date of their starting completion,
      // not the later completion that closes the interval.
      if(!dashboardOnly&&previous&&inRange(previous)){
     const group=getGroup(movementGroups,employee+'\u0000'+type,event);
      const durationSeconds=(event._time.ms-previous._time.ms)/1000;
       group.duration_count++;group.total_seconds+=durationSeconds;
      movementDurationDetails.push({
       employee_number:event.employee_number,
       employee_name:event.employee_name||'',
       movement_type:event.movement_type||'',
       movement_id:event.movement_id||'',
       start_at:previous.activity_time||'',
       end_at:event.activity_time||'',
       duration_seconds:durationSeconds,
       from_location:event.from_location||'',
       to_location:event.to_location||'',
       lpn:event.lpn||'',
       qty_moved:event.qty_moved??''
      });
    }
    lastShuCompleted.set(employee,event);
       addHourlyMovementCount(event,type,employee);
      if(previousMovementEnd)addBetweenMovementDetail(previousMovementEnd,event);
      if(isGapShiftEvent(event))lastMovementEnd.set(employee,event);
   }
   continue;
  }
   const pendingMovement=pending.get(key);
   if(pendingMovement){
   pending.delete(key);
      if(!dashboardOnly&&inRange(event)){
    const start=pendingMovement.event;
    const group=getGroup(movementGroups,employee+'\u0000'+type,event);
     const durationSeconds=(event._time.ms-start._time.ms)/1000;
      group.duration_count++;group.total_seconds+=durationSeconds;
     movementDurationDetails.push({
      employee_number:event.employee_number,
      employee_name:event.employee_name||'',
      movement_type:event.movement_type||'',
      movement_id:start.movement_id||event.movement_id||'',
      start_at:start.activity_time||'',
      end_at:event.activity_time||'',
       duration_seconds:durationSeconds,
       from_location:start.from_location||event.from_location||'',
       to_location:event.to_location||start.to_location||'',
       lpn:start.lpn||event.lpn||'',
       qty_moved:event.qty_moved??start.qty_moved??''
     });
   }
     if(pendingMovement.betweenPrevious&&inGapRange(event)&&isGapShiftEvent(event))addBetweenMovementDetail(pendingMovement.betweenPrevious,pendingMovement.event);
     if(isGapShiftEvent(event)&&isGapShiftEvent(pendingMovement.event))lastMovementEnd.set(employee,event);
  }
 }
 const byEmployee=(a,b)=>String(a.employee_name).localeCompare(String(b.employee_name))||String(a.employee_number).localeCompare(String(b.employee_number));
 const hourlyCounts=[...hourlyGroups.values()];
 hourlyCounts.sort((a,b)=>byEmployee(a,b)||a.movement_type.localeCompare(b.movement_type));
  if(dashboardOnly)return {from:eventWindow?.from||fromDate,to:eventWindow?.to||toDate,hourlyCounts,betweenMovementDetails};
    const locationCodes=[...new Set([...movementDurationDetails,...movementCountDetails].flatMap(detail=>[detail.from_location,detail.to_location])
    .map(code=>trim(code).toLowerCase()).filter(Boolean))];
    const locationCodeSet=new Set(locationCodes);
    const locationRows=(await rows('locations')).filter(location=>locationCodeSet.has(String(location.normalized_location_code||'').toLowerCase()));
   const locationTypes=new Map(locationRows.map(location=>[String(location.normalized_location_code).toLowerCase(),location.location_type||'']));
   for(const detail of movementDurationDetails){
    detail.from_location_type=locationTypes.get(trim(detail.from_location).toLowerCase())||'Unknown';
    detail.to_location_type=locationTypes.get(trim(detail.to_location).toLowerCase())||'Unknown';
   }
    for(const detail of movementCountDetails){
     detail.from_location_type=locationTypes.get(trim(detail.from_location).toLowerCase())||'Unknown';
     detail.to_location_type=locationTypes.get(trim(detail.to_location).toLowerCase())||'Unknown';
    }
    const operatorTargets=allEmployees?[]:sort(await rows('operator_targets'),'code').map(operatorTargetFromRow);
    const targetCountsByRouteHour=new Map();
    for(const detail of movementCountDetails){
     const key=`${trim(detail.from_location_type).toLowerCase()}\u0000${trim(detail.to_location_type).toLowerCase()}\u0000${detail.hour}`;
     targetCountsByRouteHour.set(key,(targetCountsByRouteHour.get(key)||0)+1);
    }
    const selectedShift=employeeShifts.get(selectedEmployeeNumber);
     const operatorTargetHourlyRows=[];
     for(const hour of operatorShiftHours(selectedShift))for(const target of operatorTargets){
      const key=`${trim(target.fromLocationType).toLowerCase()}\u0000${trim(target.toLocationType).toLowerCase()}\u0000${hour}`;
      const proposedTarget=Number(target.primaryTarget)||0,achievedTarget=targetCountsByRouteHour.get(key)||0;
      if(!achievedTarget)continue;
      operatorTargetHourlyRows.push({hour,code:target.code,fromLocationType:target.fromLocationType,toLocationType:target.toLocationType,proposedTarget,achievedTarget,achieved:achievedTarget>proposedTarget});
     }
   const movementDurations=[...movementGroups.values()].map(({duration_count,...group})=>({...group,average_seconds:duration_count?group.total_seconds/duration_count:null}));
 const betweenMovements=[...gapGroups.values()].map(group=>({employee_number:group.employee_number,employee_name:group.employee_name,count:group.count,average_seconds:group.count?group.total_seconds/group.count:0}));
 movementDurations.sort((a,b)=>byEmployee(a,b)||a.movement_type.localeCompare(b.movement_type));
 betweenMovements.sort(byEmployee);
    return {from:fromDate,to:toDate,hourlyCounts,movementDurations,movementDurationDetails,movementCountDetails,operatorTargets,operatorTargetHourlyRows,betweenMovements,betweenMovementDetails};
 }
function cachedOperatorProductivityDashboard(account,from,to){
 // Both manager roles see the same summary; authorization is checked by the
 // public service on every request, including cache hits. Keep the existing
 // 60-second freshness limit for writes from other shared-database instances.
 const key=`${from}\u0000${to}`,now=Date.now(),cached=operatorProductivityDashboardCache.get(key);
 for(const [cacheKey,value] of operatorProductivityDashboardCache)if(value.expiresAt<now)operatorProductivityDashboardCache.delete(cacheKey);
 if(cached&&(cached.expiresAt===Infinity||cached.expiresAt>now))return cached.promise;
 const entry={expiresAt:Infinity,promise:null};
 entry.promise=calculateOperatorProductivity(account,from,to,'*',true).then(data=>{
  entry.expiresAt=Date.now()+60000;
  setTimeout(()=>{
   if(operatorProductivityDashboardCache.get(key)===entry)operatorProductivityDashboardCache.delete(key);
  },60000).unref();
  return {
   dashboard:summarizeProductivityDashboard(data),
    scannerIdealTime:from===to&&!String(from).includes('T')?summarizeScannerIdealTime(data.betweenMovementDetails,from):null,
   expiresAt:entry.expiresAt
  };
 }).catch(error=>{
  if(operatorProductivityDashboardCache.get(key)===entry)operatorProductivityDashboardCache.delete(key);
  throw error;
 });
 operatorProductivityDashboardCache.set(key,entry);
 // Completed summaries are small, but bound retained date ranges as well.
 if(operatorProductivityDashboardCache.size>16){
  for(const [cacheKey,value] of operatorProductivityDashboardCache){
   if(value.expiresAt!==Infinity)operatorProductivityDashboardCache.delete(cacheKey);
   if(operatorProductivityDashboardCache.size<=16)break;
  }
 }
 return entry.promise;
}
export async function svcMovementProductivityReport(actor,shiftDate='',filters={}){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 const date=shiftDate?normalizeDateText(shiftDate):'';
 if(!date)throw appError('Choose a valid shift date.');
 const startHour=Number(filters?.startHour??0),endHour=Number(filters?.endHour??23);
 if(!Number.isInteger(startHour)||!Number.isInteger(endHour)||startHour<0||endHour>23||startHour>endHour)throw appError('Choose a valid hour range from 0 to 23.');
 const leader=trim(filters?.teamLeader),shiftType=trim(filters?.shiftType);
 const activityStatuses=Array.isArray(filters?.activityStatuses)?[...new Set(filters.activityStatuses.map(value=>trim(value)).filter(Boolean))]:[];
 if(activityStatuses.length>40||activityStatuses.some(value=>value.length>100))throw appError('Choose valid activity statuses.');
 const key=JSON.stringify([date,leader,shiftType,startHour,endHour,[...activityStatuses].sort()]);
 return movementProductivityReportCache.get(key,()=>calculateMovementProductivityReport(account,date,{startHour,endHour,leader,shiftType,activityStatuses}));
}
async function calculateMovementProductivityReport(account,date,{startHour,endHour,leader,shiftType,activityStatuses}){
 const fromDate=new Date(Date.parse(date+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
 const employeeRows=await rows('employees');
 const productivityRows=scanRows('productivity',[['activity_date','>=',fromDate],['activity_date','<=',date]],
  ['id','activity_time','employee_number','employee_name','movement_id','movement_type','action','qty_moved'],{batchSize:10000});
 const employees=new Map(employeeRows.map(employee=>[String(employee.employee_number),employee]));
  const statuses=new Set(),dailyCounts=new Map(),operatorGroups=new Map(),movementQuantities=new Map();
 const statusFilter=new Set(activityStatuses);
  const identity=row=>`${row.employee_number}\u0000${row.movement_id}\u0000${trim(row.movement_type).toLowerCase()}`;
  const events=chronologicalEvents(productivityRows,raw=>{
   const row={...raw,_time:operatorActivityTime(raw.activity_time)};
  const action=trim(row.action);
  if(action)statuses.add(action);
   const key=identity(row),qty=Number(row.qty_moved)||0;
   movementQuantities.set(key,(movementQuantities.get(key)||0)+qty);
   return row._time&&row.employee_number&&row.movement_id&&row._time.date>=fromDate&&row._time.date<=date?row:null;
  },(a,b)=>a._time.ms-b._time.ms||String(a.id).localeCompare(String(b.id)));
  const countedTerminals=new Set(),countedShu=new Set();
  for await(const event of events){
   const action=trim(event.action),type=trim(event.movement_type).toLowerCase(),key=identity(event);
   if(action==='MovementStarted'){
    if(type!=='shu consolidation')countedTerminals.delete(key);
    continue;
   }
   if(action==='MovementCancelled'||action==='MovementAbandoned'){
    countedTerminals.add(key);
    continue;
   }
   if(!PRODUCTIVITY_MOVEMENT_COUNT_ACTIONS[type]?.has(action))continue;
   if(statusFilter.size&&!statusFilter.has(action))continue;
   if(type==='shu consolidation'){
    const completedKey=`${key}\u0000${event._time.ms}`;
    if(countedShu.has(completedKey))continue;
    countedShu.add(completedKey);
   }else{
    if(countedTerminals.has(key))continue;
    countedTerminals.add(key);
   }
   const employee=employees.get(String(event.employee_number)),time=event._time;
   if(time.hour<startHour||time.hour>endHour)continue;
   if(leader&&String(employee?.reporting_line||'')!==leader)continue;
   if(shiftType&&String(employee?.shift||'')!==shiftType)continue;
   dailyCounts.set(time.date,(dailyCounts.get(time.date)||0)+1);
   if(time.date!==date)continue;
   const employeeNumber=String(event.employee_number);
   let operator=operatorGroups.get(employeeNumber);
   if(!operator){
    operator={employeeNumber,operatorName:employee?.employee_name||event.employee_name||employeeNumber,hours:Array.from({length:24},()=>({count:0,qty:0})),totalCount:0,totalQty:0};
    operatorGroups.set(employeeNumber,operator);
   }
   const hour=operator.hours[time.hour],movementQty=movementQuantities.get(key)||0;
   hour.count++;hour.qty+=movementQty;operator.totalCount++;operator.totalQty+=movementQty;
 }
 const operators=[...operatorGroups.values()].sort((a,b)=>a.operatorName.localeCompare(b.operatorName)||a.employeeNumber.localeCompare(b.employeeNumber));
 const hourTotals=Array.from({length:24},(_,hour)=>operators.reduce((total,operator)=>({
  count:total.count+operator.hours[hour].count,
  qty:total.qty+operator.hours[hour].qty
 }),{count:0,qty:0}));
 const daily=Array.from({length:8},(_,index)=>{
  const day=new Date(Date.parse(fromDate+'T00:00:00Z')+index*86400000).toISOString().slice(0,10);
   return {date:day,count:dailyCounts.get(day)||0};
 });
 const idealReport=await cachedOperatorProductivityDashboard(account,date,date);
 const {scannerIdealTimeByHour,scannerIdealTimeByOperator}=idealReport.scannerIdealTime;
 return {
  value:{shiftDate:date,fromDate,activityStatuses:[...statuses].sort((a,b)=>a.localeCompare(b)),operators,hourTotals,daily,scannerIdealTimeByHour,scannerIdealTimeByOperator},
  expiresAt:idealReport.expiresAt
 };
}
function summarizeScannerIdealTime(details,date){
  const scannerIdealTimeByHour=Array(24).fill(0);
  const scannerIdealTimeByOperator=new Map();
  for(const detail of details){
   const gapSeconds=Number(detail.gap_seconds)||0;
   if(gapSeconds<=600)continue;
   const gapStart=operatorActivityTime(detail.completed_at);
   if(!gapStart||gapStart.date!==date)continue;
   scannerIdealTimeByHour[gapStart.hour]+=gapSeconds;
   const employeeNumber=String(detail.employee_number||'');
   let operator=scannerIdealTimeByOperator.get(employeeNumber);
   if(!operator){
    operator={employeeNumber,operatorName:detail.employee_name||employeeNumber,hours:Array.from({length:24},()=>({count:0,seconds:0}))};
    scannerIdealTimeByOperator.set(employeeNumber,operator);
   }
   operator.hours[gapStart.hour].count++;
   operator.hours[gapStart.hour].seconds+=gapSeconds;
  }
  const scannerIdealTimeByOperatorRows=[...scannerIdealTimeByOperator.values()].sort((a,b)=>a.operatorName.localeCompare(b.operatorName)||a.employeeNumber.localeCompare(b.employeeNumber));
  return {scannerIdealTimeByHour,scannerIdealTimeByOperator:scannerIdealTimeByOperatorRows};
}

export async function svcProductivityDashboard(actor,from='',to=''){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 return (await cachedOperatorProductivityDashboard(account,from,to)).dashboard;
}
function summarizeProductivityDashboard(data){
 const types=[...new Set(data.hourlyCounts.map(row=>row.movement_type))].sort((a,b)=>a.localeCompare(b));
 const typeTotals=types.map(type=>({label:type,value:0}));
 const typeTotalsByName=new Map(typeTotals.map(item=>[item.label,item]));
  const byEmployee=new Map(),byTypeEmployee=new Map(),hours=Array.from({length:24},(_,hour)=>({hour,values:types.map(()=>0)}));
 for(const row of data.hourlyCounts){
  const total=row.hours.reduce((sum,count)=>sum+(count||0),0),employeeKey=String(row.employee_number);
  typeTotalsByName.get(row.movement_type).value+=total;
  let employee=byEmployee.get(employeeKey);
  if(!employee){employee={employee_number:row.employee_number,employee_name:row.employee_name,total:0};byEmployee.set(employeeKey,employee);}
  employee.total+=total;
   let employeesForType=byTypeEmployee.get(row.movement_type);
   if(!employeesForType){employeesForType=new Map();byTypeEmployee.set(row.movement_type,employeesForType);}
   let typeEmployee=employeesForType.get(employeeKey);
   if(!typeEmployee){typeEmployee={employee_number:row.employee_number,employee_name:row.employee_name,total:0};employeesForType.set(employeeKey,typeEmployee);}
   typeEmployee.total+=total;
  const typeIndex=types.indexOf(row.movement_type);
  for(let hour=0;hour<24;hour++)hours[hour].values[typeIndex]+=(row.hours[hour]||0);
 }
 const gapStats=new Map();
 for(const row of data.betweenMovementDetails){
  let employee=gapStats.get(String(row.employee_number));
  if(!employee){employee={employee_number:row.employee_number,employee_name:row.employee_name,gaps:0,longGaps:0};gapStats.set(String(row.employee_number),employee);}
  employee.gaps++;
  if(Number(row.gap_seconds)>300)employee.longGaps++;
 }
 const employeeLabel=employee=>employee.employee_name?employee.employee_name+' ('+employee.employee_number+')':String(employee.employee_number);
  const idealTimeByOperatorMap=new Map();
  for(const detail of data.betweenMovementDetails){
   const employeeNumber=String(detail.employee_number),gapSeconds=Math.max(0,Number(detail.gap_seconds)||0);
   let operator=idealTimeByOperatorMap.get(employeeNumber);
   if(!operator){
    operator={employee_number:detail.employee_number,employee_name:detail.employee_name||'',operator:employeeLabel(detail),over5Minutes:0,over10Minutes:0,highestGapSeconds:0};
    idealTimeByOperatorMap.set(employeeNumber,operator);
   }
   if(gapSeconds>300)operator.over5Minutes++;
   if(gapSeconds>600)operator.over10Minutes++;
   operator.highestGapSeconds=Math.max(operator.highestGapSeconds,gapSeconds);
  }
  const idealTimeByOperator=[...idealTimeByOperatorMap.values()].sort((a,b)=>
   b.over5Minutes-a.over5Minutes||b.over10Minutes-a.over10Minutes||b.highestGapSeconds-a.highestGapSeconds||a.operator.localeCompare(b.operator)
  );
 const longGapCount=[...gapStats.values()].reduce((sum,row)=>sum+row.longGaps,0);
  const topEmployeesByType=[...byTypeEmployee].map(([movement_type,employees])=>({
   movement_type,
   employees:[...employees.values()].sort((a,b)=>b.total-a.total||employeeLabel(a).localeCompare(employeeLabel(b)))
     .slice(0,15).map(row=>({...row,label:employeeLabel(row)}))
  }));
 return {
  from:data.from,to:data.to,totalMovements:typeTotals.reduce((sum,item)=>sum+item.value,0),
   activeEmployees:byEmployee.size,longGapCount,typeTotals,hourlyCounts:hours,idealTimeByOperator,
  topEmployees:[...byEmployee.values()].sort((a,b)=>b.total-a.total||employeeLabel(a).localeCompare(employeeLabel(b))).slice(0,10).map(row=>({...row,label:employeeLabel(row)})),
   topEmployeesByType,
  longGapEmployees:[...gapStats.values()].filter(row=>row.longGaps>0).map(row=>({...row,share:row.longGaps/row.gaps*100,label:employeeLabel(row)}))
   .sort((a,b)=>b.longGaps-a.longGaps||a.label.localeCompare(b.label)).slice(0,10)
 };
}
export async function svcListEmploymentTypes(){return sort(await rows('employment_types'),'type_name').map(r=>({id:r.id,name:r.type_name}));}
export async function svcAddEmploymentType(actor,name){requireRole(await requireAccount(actor),maintenance);name=trim(name);if(!name)throw appError('Enter a Core/Agency name.');if(name.length>40)throw appError('Names can be up to 40 characters.');if((await rows('employment_types',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That Core/Agency entry already exists.',409);const r={id:uuid(),type_name:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('employment_types',r);}
export async function svcDeleteEmploymentType(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('employment_types',id);}
export async function svcListFinance(){return sort(await rows('finance_codes'),'finance_name').map(r=>({id:r.id,name:r.finance_name}));}
export async function svcAddFinance(actor,name){requireRole(await requireAccount(actor),maintenance);name=trim(name);if(!name)throw appError('Enter a Finance name.');if(name.length>100)throw appError('Finance names can be up to 100 characters.');if((await rows('finance_codes',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That Finance entry already exists.',409);const r={id:uuid(),finance_name:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('finance_codes',r);}
export async function svcDeleteFinance(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('finance_codes',id);}
async function orderedPlanningMetricRows(){
 const metrics=await rows('planning_model_metrics');
 const validOrder=value=>Number.isInteger(Number(value))&&Number(value)>0;
 metrics.sort((a,b)=>{
  const aValid=validOrder(a.display_order),bValid=validOrder(b.display_order);
  if(aValid&&bValid&&Number(a.display_order)!==Number(b.display_order))return Number(a.display_order)-Number(b.display_order);
  if(aValid!==bValid)return aValid?-1:1;
  return String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.metric_name||'').localeCompare(String(b.metric_name||''));
 });
 const needsBackfill=metrics.some((metric,index)=>Number(metric.display_order)!==index+1);
 if(needsBackfill)await store.batch(async tx=>{
  for(let index=0;index<metrics.length;index++)await tx.updateDoc('planning_model_metrics',metrics[index].id,{display_order:index+1});
 });
 return metrics.map((metric,index)=>({...metric,display_order:index+1}));
}
function planningMetricOrder(value,max,fallback){
 if(value===undefined||value===null||trim(value)==='')return fallback;
 const order=Number(value);
 if(!Number.isInteger(order)||order<1||order>max)throw appError(`Order number must be a whole number from 1 to ${max}.`);
 return order;
}
export async function svcListPlanningModelMetrics(){return (await orderedPlanningMetricRows()).map(r=>({id:r.id,name:r.metric_name,order:r.display_order}));}
export async function svcPlanningModel(actor,fromAt,toAt,leaderNumbers,windows={}){
 const a=await requireAccount(actor);requireRole(a,managerRoles);
 fromAt=trim(fromAt);toAt=trim(toAt);
 const dateTimePattern=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
 if(!dateTimePattern.test(fromAt)||!dateTimePattern.test(toAt)||fromAt>toAt)throw appError('Choose a valid From and To date/time range.');
 const fromDate=fromAt.slice(0,10),toDate=toAt.slice(0,10);
 if(dateDay(toDate)-dateDay(fromDate)>366)throw appError('Choose a date/time range of up to 366 days.');
 const leaders=await svcTeamLeaders(),validLeaders=new Set(leaders.map(x=>x.number));
 if(!Array.isArray(leaderNumbers))throw appError('Select one or more team leaders.');
 const selected=new Set(leaderNumbers.map(x=>trim(x)).filter(x=>validLeaders.has(x)));
 const metricRows=await orderedPlanningMetricRows();
 const employees=await rows('employees'),employeeByNumber=new Map(employees.map(e=>[e.employee_number,e]));
 const statuses=await rows('attendance_statuses');
 const statusByCode=new Map(statuses.map(s=>[nz(s.status_code).toUpperCase(),nz(s.description).toLowerCase()]));
  const attendance=await rows('attendance',[['attendance_date','>=',fromDate],['attendance_date','<=',toDate]]);
  const productivity=await rows('productivity',[['activity_date','>=',fromDate],['activity_date','<=',toDate]]);
  const savedValues=await rows('planning_model_values');
 const todayKey=toDate,previousKey=dateKey(dateDay(todayKey)-1);
 const isInRange=record=>{
  const stamp=nz(record.attendance_date)+(nz(record.attendance_time)?'T'+nz(record.attendance_time).slice(0,5):'T00:00');
  return stamp>=fromAt&&stamp<=toAt;
 };
  const fromMs=Date.parse(fromAt.replace('T',' ') + ':00Z');
  const toMs=Date.parse(toAt.replace('T',' ') + ':59Z');
  const movementCounts=new Map(),movementUnits=new Map(),countedMovements=new Set();
  const leaderFor=number=>nz(employeeByNumber.get(number)?.reporting_line);
  const movementEvents=productivity.map(row=>({...row,_time:operatorActivityTime(row.activity_time)}))
   .filter(row=>row._time&&row._time.ms>=fromMs&&row._time.ms<=toMs&&selected.has(leaderFor(row.employee_number)))
   .sort((a,b)=>a._time.ms-b._time.ms);
  for(const event of movementEvents){
   const type=nz(event.movement_type).trim().toLowerCase();
   if(!['put away','replenishment'].includes(type)||!PRODUCTIVITY_MOVEMENT_COUNT_ACTIONS[type]?.has(String(event.action||'')))continue;
   const identity=[event.employee_number,event.movement_id,type].join('\u0000');
   if(countedMovements.has(identity))continue;
   countedMovements.add(identity);
   const day=event._time.date,leader=leaderFor(event.employee_number),typeKey=[day,type].join('\u0000'),leaderKey=[day,leader].join('\u0000');
   movementCounts.set(typeKey,(movementCounts.get(typeKey)||0)+1);
   movementUnits.set(leaderKey,(movementUnits.get(leaderKey)||0)+(Number(event.qty_moved)||0));
  }
 return {
   from:fromAt,to:toAt,leaders:[...selected],
  metrics:metricRows.map(metric=>{
   const windowValue=windows&&windows[metric.id]==='Today'?'Today':'Previous Day';
   const reportDate=windowValue==='Today'?todayKey:previousKey;
   const scopeKey=JSON.stringify([fromAt,toAt,[...selected].sort(),windowValue]);
   const saved=savedValues.find(row=>row.scope_key===scopeKey&&row.metric_id===metric.id);
   const matching=attendance.filter(record=>{
    const employee=employeeByNumber.get(record.employee_number);
    const leader=nz(record.team_leader_number)||nz(employee?.reporting_line);
    return selected.has(leader)&&record.attendance_date===reportDate&&isInRange(record);
   });
   const name=nz(metric.metric_name).toLowerCase();
   let plannedScheduled=null;
   if(/holiday\s*headcount/.test(name)){
    plannedScheduled=matching.filter(record=>{
     const code=nz(record.attendance_status).toUpperCase(),description=statusByCode.get(code)||'';
     return code==='H'||description.includes('holiday');
    }).length;
   }else if(/daily\s*absence/.test(name)){
    plannedScheduled=matching.filter(record=>{
     const code=nz(record.attendance_status).toUpperCase(),description=statusByCode.get(code)||'';
     return code==='A'||description.includes('absent')||description.includes('absence');
    }).length;
    }else if(/put[- ]?away completed/.test(name)){
     plannedScheduled=movementCounts.get([reportDate,'put away'].join('\u0000'))||0;
    }else if(/replenishments? completed/.test(name)){
     plannedScheduled=movementCounts.get([reportDate,'replenishment'].join('\u0000'))||0;
    }else if(/lines processed/.test(name)){
     plannedScheduled=(movementCounts.get([reportDate,'put away'].join('\u0000'))||0)+(movementCounts.get([reportDate,'replenishment'].join('\u0000'))||0);
    }else if(/units processed/.test(name)){
     plannedScheduled=[...selected].reduce((sum,leader)=>sum+(movementUnits.get([reportDate,leader].join('\u0000'))||0),0);
    }else if(/planned lines|planned units|planned replenishments/.test(name)){
     plannedScheduled=saved?.planned_scheduled??null;
   }
    const actual=saved?.actual_value??null,target=saved?.target_value??null;
    return {id:metric.id,name:metric.metric_name,order:metric.display_order,window:windowValue,reportDate,plannedScheduled,actual,target,variance:actual==null||plannedScheduled==null?null:Number(actual)-Number(plannedScheduled)};
  })
 };
}
export async function svcSavePlanningModelValues(actor,fromAt,toAt,leaderNumbers,windows={},values={}){
 const account=await requireAccount(actor);requireRole(account,managerRoles);
 if(!values||typeof values!=='object'||Array.isArray(values))throw appError('Enter valid Planning Model values.');
 const model=await svcPlanningModel(account,fromAt,toAt,leaderNumbers,windows);
 const selected=[...new Set(leaderNumbers.map(value=>trim(value)))].sort();
 const numberOrNull=value=>{
  if(value===null||value===undefined||trim(value)==='')return null;
  const number=Number(value);
  if(!Number.isFinite(number)||number<0||number>1000000000)throw appError('Values must be non-negative numbers.');
  return number;
 };
 const metrics=await orderedPlanningMetricRows();
 await store.batch(async tx=>{
  for(const metric of metrics){
   const windowValue=windows?.[metric.id]==='Today'?'Today':'Previous Day';
   const scopeKey=JSON.stringify([model.from,model.to,selected,windowValue]);
   const input=values[metric.id]||{};
   const manualPlanned=/planned lines|planned units|planned replenishments/i.test(metric.metric_name);
   const id=JSON.stringify([scopeKey,metric.id]);
   await tx.setDoc('planning_model_values',id,{
    id,scope_key:scopeKey,metric_id:metric.id,
    planned_scheduled:manualPlanned?numberOrNull(input.plannedScheduled):null,
    actual_value:numberOrNull(input.actual),target_value:numberOrNull(input.target),
    updated_by:account.username||account.employeeNumber||'',updated_at:nowIso()
   });
  }
 });
 return {saved:true};
}
export async function svcAddPlanningModelMetric(actor,name,requestedOrder){
 requireRole(await requireAccount(actor),maintenance);
 name=trim(name);
 if(!name)throw appError('Enter a Planning Model Metric name.');
 if(name.length>100)throw appError('Planning Model Metric names can be up to 100 characters.');
 if((await rows('planning_model_metrics',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That Planning Model Metric already exists.',409);
 const current=await orderedPlanningMetricRows(),order=planningMetricOrder(requestedOrder,current.length+1,current.length+1);
 const r={id:uuid(),metric_name:name,normalized_name:name.toLowerCase(),display_order:order,created_at:nowIso()};
 await store.batch(async tx=>{
  for(const metric of current)if(metric.display_order>=order)await tx.updateDoc('planning_model_metrics',metric.id,{display_order:metric.display_order+1});
  await tx.setDoc('planning_model_metrics',r.id,r);
 });
 return r.id;
}
export async function svcUpdatePlanningModelMetric(actor,id,name,requestedOrder){
 requireRole(await requireAccount(actor),maintenance);
 const existing=await byId('planning_model_metrics',id);
 if(!existing)throw appError('Planning Model Metric not found.',404);
 name=trim(name);
 if(!name)throw appError('Enter a Planning Model Metric name.');
 if(name.length>100)throw appError('Planning Model Metric names can be up to 100 characters.');
 if((await rows('planning_model_metrics',[['normalized_name','==',name.toLowerCase()]])).some(row=>row.id!==id))throw appError('That Planning Model Metric already exists.',409);
 const metrics=await orderedPlanningMetricRows(),oldOrder=metrics.find(metric=>metric.id===id)?.display_order;
 if(!oldOrder)throw appError('Planning Model Metric not found.',404);
 const newOrder=planningMetricOrder(requestedOrder,metrics.length,oldOrder);
 await store.batch(async tx=>{
  if(newOrder<oldOrder){
   for(const metric of metrics)if(metric.id!==id&&metric.display_order>=newOrder&&metric.display_order<oldOrder)await tx.updateDoc('planning_model_metrics',metric.id,{display_order:metric.display_order+1});
  }else if(newOrder>oldOrder){
   for(const metric of metrics)if(metric.id!==id&&metric.display_order>oldOrder&&metric.display_order<=newOrder)await tx.updateDoc('planning_model_metrics',metric.id,{display_order:metric.display_order-1});
  }
  await tx.updateDoc('planning_model_metrics',id,{metric_name:name,normalized_name:name.toLowerCase(),display_order:newOrder});
 });
}
export async function svcDeletePlanningModelMetric(actor,id){
 requireRole(await requireAccount(actor),maintenance);
 const metrics=await orderedPlanningMetricRows();
 if(!metrics.some(metric=>metric.id===id))throw appError('Planning Model Metric not found.',404);
 await store.batch(async tx=>{
  await tx.deleteDoc('planning_model_metrics',id);
  for(const metric of metrics)if(metric.id!==id&&metric.display_order>metrics.find(item=>item.id===id).display_order)await tx.updateDoc('planning_model_metrics',metric.id,{display_order:metric.display_order-1});
 });
}
export async function svcListSkills(){return sort(await rows('skill_tasks'),'skill_name').map(r=>({id:r.id,name:r.skill_name}));}
export async function svcAddSkill(actor,name){requireRole(await requireAccount(actor),maintenance);name=trim(name);if(!name)throw appError('Enter a Skill/Task name.');if(name.length>100)throw appError('Skill/Task names can be up to 100 characters.');if((await rows('skill_tasks',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That Skill/Task entry already exists.',409);const r={id:uuid(),skill_name:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('skill_tasks',r);}
export async function svcDeleteSkill(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('skill_tasks',id);}
export async function svcListShifts(){return sort(await rows('shifts'),'shift_name').map(r=>({id:r.id,name:r.shift_name,time:nz(r.shift_time)}));}
export async function svcAddShift(actor,name,time){requireRole(await requireAccount(actor),maintenance);name=trim(name);time=trim(time);if(!name)throw appError('Enter a shift name.');if(name.length>60)throw appError('Shift names can be up to 60 characters.');if(!/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(time))throw appError('Select a start and end time for the shift.');if((await rows('shifts',[['normalized_name','==',name.toLowerCase()]])).length)throw appError('That shift already exists.',409);const r={id:uuid(),shift_name:name,normalized_name:name.toLowerCase(),shift_time:time,created_at:nowIso()};await put('shifts',r);}
export async function svcDeleteShift(actor,id){requireRole(await requireAccount(actor),maintenance);await store.deleteDoc('shifts',id);}
export async function svcExtendedAttendance(actor,from,to){const a=await requireAccount(actor);requireRole(a,maintenance);from=normalizeDateText(from);to=normalizeDateText(to);if(!from||!to)throw appError('Choose a valid From and To date.');if(from>to)throw appError('The From date must be on or before the To date.');if(dateDay(to)-dateDay(from)+1>366)throw appError('Choose a date range of up to 366 days.');const end=to<today()?to:today(),manager=isManager(a),all=await rows('employees'),inScope=all.filter(e=>manager||e.reporting_line===a.employeeNumber).sort((x,y)=>String(x.employee_name||'').localeCompare(String(y.employee_name||''))),emap=new Map(all.map(e=>[e.employee_number,e])),attendance=await rows('attendance',[['attendance_date','>=',from],['attendance_date','<=',to]]),statuses=sort(await rows('attendance_statuses'),'status_code'),result={from,to,days:dateDay(to)-dateDay(from)+1,employees:[],statuses:[]},byNo=new Map(),getEmployee=(number,attName='')=>{let item=byNo.get(number);if(item)return item;const e=emap.get(number)||{},line=nz(e.reporting_line),leader=emap.get(line),mgr=leader?emap.get(leader.reporting_manager):null,start=normalizeDateText(e.start_date)||'',first=start>from?start:from,expected=first<=end?dateDay(end)-dateDay(first)+1:0;item={employeeNumber:number,name:nz(e.employee_name)||attName||number,shift:nz(e.shift),leaderNumber:line,leaderName:line?(leader?.employee_name||line):'Unassigned',managerNumber:leader?nz(leader.reporting_manager):'',managerName:leader?(mgr?.employee_name||leader.reporting_manager||'No manager assigned'):'No manager assigned',counts:{},total:0,present:0,expected,missing:0};if(e.user_role===ROLE.NORMAL_USER||!manager)item.inBudget=true;item.bradford={spells:0,days:0,sick:0,absent:0,score:0,list:[]};byNo.set(number,item);result.employees.push(item);return item;};for(const e of inScope)if(e.user_role===ROLE.NORMAL_USER||!manager)getEmployee(e.employee_number);const visible=attendance.filter(x=>manager||emap.get(x.employee_number)?.reporting_line===a.employeeNumber);for(const r of visible){const item=getEmployee(r.employee_number,r.employee_name),code=nz(r.attendance_status).toUpperCase();item.counts[code]=(item.counts[code]||0)+1;item.total++;if(code==='P')item.present++;}for(const e of result.employees)e.missing=Math.max(0,e.expected-e.total);
 const abs=visible.filter(x=>['S','A'].includes(String(x.attendance_status).toUpperCase())).sort((x,y)=>x.employee_number.localeCompare(y.employee_number)||x.attendance_date.localeCompare(y.attendance_date)),byAbs=new Map();for(const r of visible){const key=r.employee_number,code=String(r.attendance_status).toUpperCase();if(!['S','A','RD','SRD','RDH','HRD'].includes(code)){const a=byAbs.get(key)||{breaks:[],absence:[]};a.breaks.push(r.attendance_date);byAbs.set(key,a);}if(['S','A'].includes(code)){const a=byAbs.get(key)||{breaks:[],absence:[]};a.absence.push(r.attendance_date);byAbs.set(key,a);}}for(const r of abs){const item=getEmployee(r.employee_number,r.employee_name),bf=item.bradford,prev=byAbs.get(r.employee_number)||{breaks:[],absence:[]},prevAbs=prev.absence.filter(d=>d<r.attendance_date).sort().at(-1),prevBreak=prev.breaks.filter(d=>d<r.attendance_date).sort().at(-1);if(!bf.list.length||!prevAbs||(prevBreak&&prevBreak>prevAbs)){bf.list.push({from:r.attendance_date,to:r.attendance_date,days:0});bf.spells++;}const spell=bf.list.at(-1);spell.to=r.attendance_date;spell.days++;bf.days++;if(String(r.attendance_status).toUpperCase()==='S')bf.sick++;else bf.absent++;}for(const e of result.employees){e.bradford.score=e.bradford.spells*e.bradford.spells*e.bradford.days;}for(const s of statuses)result.statuses.push({code:nz(s.status_code).toUpperCase(),description:nz(s.description)});
 const presentBy=new Map();for(const r of visible)if(r.attendance_status==='P')presentBy.set(r.attendance_date,(presentBy.get(r.attendance_date)||0)+1);const starts=inScope.filter(e=>e.user_role===ROLE.NORMAL_USER||!manager).map(e=>normalizeDateText(e.start_date)||'');result.daily=[];for(let n=dateDay(from);n<=dateDay(end);n++){const key=dateKey(n);result.daily.push({date:key,budget:starts.filter(s=>!s||s<=key).length,present:presentBy.get(key)||0});}const names=Object.fromEntries((await svcTeamLeaders()).map(l=>[l.number,l.name]));result.leaderBudgets=[];for(const b of await rows('team_leader_budgets'))if(names[b.team_leader_number]&&(manager||b.team_leader_number===a.employeeNumber))result.leaderBudgets.push({number:b.team_leader_number,name:names[b.team_leader_number],budget:Number(b.budget_headcount)||0,revised:Number(b.revised_budget_headcount)||0});return result;}
function incidentReviewed(i){return !!(i.reviewedAt||i.reviewedBy||(i.status&&i.status!=='Pending review'));}
function canEditIncident(i,a){return incidentReviewed(i)?a.role===ROLE.SUPER_ADMIN:i.reporterNumber===a.employeeNumber;}
function canDeleteIncident(i,a){return incidentReviewed(i)?isManager(a):i.reporterNumber===a.employeeNumber;}
function incidentFromRow(r){return {id:r.id,title:r.title,type:r.incident_type,location:r.incident_location,severity:r.severity,occurredAt:r.occurred_at,description:r.incident_description,reporterNumber:r.reporter_number,reporterName:nz(r.reporter_name),reporterRole:nz(r.reporter_role),assignedTeamLeaderNumber:nz(r.team_leader_number),assignedTeamLeaderName:nz(r.team_leader_name),createdAt:r.created_at,updatedAt:nz(r.updated_at),status:r.review_status,reviewComment:nz(r.review_comment),reviewedBy:nz(r.reviewed_by),reviewedAt:nz(r.reviewed_at),images:[]};}
async function loadIncident(id){const r=await byId('incidents',id);if(!r)throw appError('Incident no longer exists.',404);return incidentFromRow(r);}
export async function svcListIncidentCategories(actor){await requireAccount(actor);return sort(await rows('incident_categories'),'category_name').map(row=>({id:row.id,name:row.category_name}));}
export async function svcAddIncidentCategory(actor,name){const account=await requireAccount(actor);requireRole(account,managerRoles);name=trim(name);if(!name||name.length>100)throw appError('Enter a category name up to 100 characters.');if(await one('incident_categories',[['normalized_name','==',name.toLowerCase()]]))throw appError('That incident category already exists.',409);const row={id:uuid(),category_name:name,normalized_name:name.toLowerCase(),created_at:nowIso()};await put('incident_categories',row);return row.id;}
export async function svcUpdateIncidentCategory(actor,id,name){const account=await requireAccount(actor);requireRole(account,managerRoles);const current=await byId('incident_categories',id);if(!current)throw appError('Incident category not found.',404);name=trim(name);if(!name||name.length>100)throw appError('Enter a category name up to 100 characters.');const duplicate=await one('incident_categories',[['normalized_name','==',name.toLowerCase()]]);if(duplicate&&duplicate.id!==id)throw appError('That incident category already exists.',409);await store.transaction(async tx=>{await tx.updateDoc('incident_categories',id,{category_name:name,normalized_name:name.toLowerCase()});for(const incident of await tx.list('incidents',[['incident_type','==',current.category_name]]))await tx.updateDoc('incidents',incident.id,{incident_type:name});});}
export async function svcDeleteIncidentCategory(actor,id){const account=await requireAccount(actor);requireRole(account,managerRoles);const category=await byId('incident_categories',id);if(!category)throw appError('Incident category not found.',404);if((await rows('incidents',[['incident_type','==',category.category_name]])).length)throw appError('This category is used by incident reports and cannot be deleted.');await store.deleteDoc('incident_categories',id);}
async function validateIncidentFields(f){const title=trim(f.title),description=trim(f.description),category=await one('incident_categories',[['normalized_name','==',trim(f.type).toLowerCase()]]);if(!title||title.length>120||!category||!INCIDENT_SEVERITIES.includes(f.severity)||!parseLocalDateTime(f.occurredAt)||!description||description.length>3000)throw appError('Enter a valid incident title, category, severity, date, and description.');const area=await one('warehouse_areas',[['normalized_name','==',trim(f.location).toLowerCase()]]);if(!area)throw appError('Choose a current warehouse area before saving this report.');return {title,type:category.category_name,description,location:area.area_name};}
export async function svcListIncidents(actor){const a=await requireAccount(actor),all=isManager(a),rs=sort(all?await rows('incidents'):await rows('incidents',[['reporter_number','==',a.employeeNumber]]),'created_at').reverse(),imageRows=await rows('incident_images'),byId=new Map(),result=rs.map(r=>{const i=incidentFromRow(r);byId.set(i.id,i);return i;});for(const r of imageRows){const owner=byId.get(r.incident_id);if(owner)owner.images.push({id:r.id,name:r.file_name,type:r.mime_type,size:Number(r.file_size)});}return result;}
const incidentImageMime = image => {
 if (image.type === 'image/png' && image.bytes.length >= 8 && image.bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return true;
 if (image.type === 'image/jpeg' && image.bytes.length >= 3 && image.bytes[0]===0xff && image.bytes[1]===0xd8 && image.bytes[2]===0xff) return true;
 if (image.type === 'image/gif' && ['GIF87a','GIF89a'].includes(image.bytes.subarray(0,6).toString('ascii'))) return true;
 return image.type === 'image/webp' && image.bytes.length >= 12 &&
  image.bytes.subarray(0,4).toString('ascii') === 'RIFF' &&
  image.bytes.subarray(8,12).toString('ascii') === 'WEBP';
};
function validateIncidentImages(pending){
 if(!Array.isArray(pending))throw appError('The image attachments are invalid.');
 if(pending.length>MAX_IMAGES)throw appError('You can attach up to '+MAX_IMAGES+' images.');
 const base64Pattern=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
 return pending.map(image=>{
  if(!image||typeof image!=='object'||typeof image.type!=='string'||typeof image.base64!=='string'||typeof image.name!=='string')throw appError('An image attachment is invalid.');
  if(image.base64.length>4*Math.ceil(MAX_IMAGE_SIZE/3)||!base64Pattern.test(image.base64))throw appError('An image attachment is invalid or too large.');
  const bytes=Buffer.from(image.base64,'base64');
  if(!bytes.length||bytes.length>MAX_IMAGE_SIZE||!Number.isSafeInteger(image.size)||image.size!==bytes.length)throw appError('Each image must be 8 MB or smaller.');
  const type=image.type.toLowerCase();
  const normalized={...image,type,bytes};
  if(!incidentImageMime(normalized))throw appError('Use a valid PNG, JPEG, GIF, or WebP image.');
  return normalized;
 });
}
export async function svcSaveIncident(actor,report,pending){const a=await requireAccount(actor),clean=await validateIncidentFields(report),images=validateIncidentImages(pending??[]);let leader=null;if(a.role===ROLE.TEAM_LEADER)report.assignedTeamLeaderNumber=a.employeeNumber;if(report.assignedTeamLeaderNumber){leader=await one('employees',[['employee_number','==',report.assignedTeamLeaderNumber],['user_role','==',ROLE.TEAM_LEADER]]);if(!leader)throw appError('Select a current team leader before saving this report.');}const id=uuid(),created=nowIso(),incident={id,title:clean.title,incident_type:clean.type,incident_location:clean.location,severity:report.severity,occurred_at:report.occurredAt,incident_description:clean.description,reporter_number:a.employeeNumber,reporter_name:a.name,reporter_role:a.role,team_leader_number:leader?leader.employee_number:null,team_leader_name:leader?leader.employee_name:null,created_at:created,updated_at:null,review_status:'Pending review',review_comment:null,reviewed_by:null,reviewed_at:null},saved=[];try{await store.setDoc('incidents',id,incident);for(const image of images){const imageId=uuid(),path=`incident_images/${id}/${imageId}`,bytes=image.bytes,meta={id:imageId,incident_id:id,file_name:image.name.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,255),mime_type:image.type,file_size:bytes.length,storage_path:path};await storage.save(path,bytes,image.type);saved.push(meta);await put('incident_images',meta);}}catch(e){const cleanup=await Promise.allSettled(saved.flatMap(x=>[storage.delete(x.storage_path),store.deleteDoc('incident_images',x.id)]));try{await store.deleteDoc('incidents',id);}catch(error){cleanup.push({status:'rejected',reason:error});}const errors=cleanup.filter(result=>result.status==='rejected').map(result=>result.reason);if(errors.length)throw new AggregateError([e,...errors],'Incident submission and attachment cleanup failed.');throw e;}return id;}
export async function svcReviewIncident(actor,id,status,comment){const a=await requireAccount(actor);requireRole(a,managerRoles);await loadIncident(id);if((status!=='Reviewed'&&status!=='Pending review')||typeof comment!=='string')throw appError('Enter a valid review status and comment.');if(comment.length>2000)throw appError('Reviewer comments can be up to 2000 characters.');await store.updateDoc('incidents',id,{review_status:status,review_comment:dbValue(comment),reviewed_by:a.name,reviewed_at:nowIso()});}
export async function svcUpdateIncident(actor,id,updates){const a=await requireAccount(actor),inc=await loadIncident(id);if(!canEditIncident(inc,a))throw appError('You cannot edit this incident.',403);const clean=await validateIncidentFields(updates);await store.updateDoc('incidents',id,{title:clean.title,incident_type:clean.type,incident_location:clean.location,severity:updates.severity,occurred_at:updates.occurredAt,incident_description:clean.description,updated_at:nowIso()});}
export async function svcDeleteIncident(actor,id){const a=await requireAccount(actor),inc=await loadIncident(id);if(!canDeleteIncident(inc,a))throw appError('You cannot delete this incident.',403);for(const im of await rows('incident_images',[['incident_id','==',id]])){await storage.delete(im.storage_path);await store.deleteDoc('incident_images',im.id);}await store.deleteDoc('incidents',id);}
export async function svcImageDataUri(actor,image){const a=await requireAccount(actor),r=await byId('incident_images',image?.id);if(!r)throw appError('Attachment not found.',404);const inc=await byId('incidents',r.incident_id);if(!inc||(!isManager(a)&&inc.reporter_number!==a.employeeNumber))throw appError('Attachment not found.',404);const bytes=await storage.read(r.storage_path);if(!bytes)throw appError('Attachment not found.',404);return `data:${r.mime_type};base64,${bytes.toString('base64')}`;}











