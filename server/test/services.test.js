import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp} from '../src/server.js';
import * as services from '../src/services.js';
import {MemoryStore} from '../src/store/memory.js';
import {MemoryStorage} from '../src/storage/memory.js';
import {SupabaseStorage} from '../src/storage/supabase.js';
import {seedStore} from '../src/store/schema.js';
import {passwordHash} from '../src/util.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..','..');


const adminForm={username:'wh-1',employeeNumber:'wh-1',employeeName:'Alex Admin',telephone:'555',email:'alex@example.com',password:'password1'};
test('services preserve authentication, employee, attendance, and incident rules',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const first=await services.svcRegister(adminForm);assert.equal(first.account.role,'SUPER_ADMIN');assert.equal(first.token.length,64);
 assert.equal((await services.svcLogin('WH-1','password1',false)).token.length,64);
 assert.equal((await services.svcLogin('ALEX@example.com','password1',false)).remember,false);
 await assert.rejects(services.svcLogin('wh-1','badpass',false),e=>e.code===401&&e.appMessage==='That username and password combination was not found.');
 const leader={employeeNumber:'tl-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'};
 await services.svcCreateEmployee(first.account,leader);const workers=await services.svcCreateEmployee(first.account,{employeeNumber:'w-2',employeeName:'Worker Two',telephone:'2',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3',reportingLine:'Lead One (TL-1)'});
 assert.equal(workers,undefined);const account=(await services.svcListEmployees(first.account)).find(x=>x.employeeNumber==='W-2');assert.equal(account.reportingLine,'TL-1');
 await services.svcAddShift(first.account,'Day','06:00-14:00');await services.svcAddFinance(first.account,'Inbound');await services.svcAddSkill(first.account,'Picker');await services.svcAddEmploymentType(first.account,'Temp');
 const updated=await services.svcUpdateEmployee(first.account,'W-2',{employeeNumber:'W-2',employeeName:'Worker Two',telephone:'2',role:'NORMAL_USER',shift:'Day',finance:'Inbound',skillTask:'Picker',employmentType:'Temp'});assert.equal(updated.shiftTime,'06:00-14:00');
 const statuses=await services.svcListAttendanceStatuses(first.account);assert.equal(statuses.length,5);const list=await services.svcListAttendance((await services.svcLogin('TL-1','password2',false)).account,'2026-10-08','08:00',false);assert.equal(list.length,1);
 assert.equal(await services.svcSaveAttendance((await services.svcLogin('TL-1','password2',false)).account,[{employeeNumber:'W-2',date:'2026-10-08',time:'06:00',status:'P'}]),1);
 assert.equal((await services.svcDailyAttendance(first.account,'2026-10-08')).records.length,1);
 const area=await services.svcAddArea(first.account,'Receiving Dock');const report={title:'Pallet fell',type:'Injury',severity:'Low',location:'receiving dock',occurredAt:'2026-10-05T09:30',description:'A pallet fell.'};
  const locationType=await services.svcAddLocationType(first.account,'Bulk');
  assert.equal(locationType.name,'Bulk');
  await assert.rejects(services.svcAddLocationType(first.account,'bulk'),e=>e.code===409);
  assert.equal((await services.svcListLocationTypes())[0].name,'Bulk');
 const b64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/AAAAAElFTkSuQmCC';const imageBytes=Buffer.from(b64,'base64');const incidentId=await services.svcSaveIncident(account,report,[{name:'photo.png',type:'image/png',size:imageBytes.length,base64:b64}]);const mine=await services.svcListIncidents(account);assert.equal(mine.length,1);assert.equal(await services.svcImageDataUri(account,mine[0].images[0]),`data:image/png;base64,${b64}`);
 await assert.rejects(services.svcSaveIncident(account,report,[{name:'photo.svg',type:'image/svg+xml',size:imageBytes.length,base64:b64}]),e=>e.code===400);
 await assert.rejects(services.svcSaveIncident(account,report,[{name:'photo.png',type:'image/png',size:imageBytes.length+1,base64:b64}]),e=>e.code===400);
 await assert.rejects(services.svcImageDataUri((await services.svcLogin('TL-1','password2',false)).account,mine[0].images[0]),e=>e.code===404);
 await services.svcDeleteIncident(account,incidentId);assert.equal((await services.svcListIncidents(account)).length,0);assert.equal(storage.files.size,0);
 await services.svcDeleteEmployee(first.account,'TL-1');assert.equal(await store.getDoc('employees','TL-1'),null);
 await services.svcDeleteArea(first.account,area.id);
  await services.svcDeleteLocationType(first.account,locationType.id);
});
test('incident photos upload to Supabase, remain viewable, and are removed with the report',async()=>{
 const store=new MemoryStore(),objects=new Map(),calls=[];
 const storage=new SupabaseStorage({
  url:'https://storage.example.invalid',serviceRoleKey:'test-server-key',
  fetch:async(url,options)=>{
   calls.push(options.method);
   if(options.method==='POST'){objects.set(url,Buffer.from(options.body));return Response.json({});}
   if(options.method==='DELETE'){objects.delete(url);return Response.json({});}
   return new Response(objects.get(url));
  }
 });
 services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const account=(await services.svcRegister(adminForm)).account;
 await services.svcAddArea(account,'Dock');
 const bytes=Buffer.from([137,80,78,71,13,10,26,10]),base64=bytes.toString('base64');
 const id=await services.svcSaveIncident(account,{title:'Pallet fell',type:'Injury',severity:'Low',location:'Dock',occurredAt:'2026-10-05T09:30',description:'A pallet fell.'},[{name:'photo.png',type:'image/png',size:bytes.length,base64}]);
 const [image]=await store.list('incident_images');
 assert.equal(image.incident_id,id);
 assert.equal(image.file_size,bytes.length);
 assert.deepEqual(objects.get(`https://storage.example.invalid/storage/v1/object/incident-images/${image.storage_path}`),bytes);
 assert.equal(await services.svcImageDataUri(account,{id:image.id}),`data:image/png;base64,${base64}`);
 await services.svcDeleteIncident(account,id);
 assert.equal(objects.size,0);
 assert.deepEqual(await store.list('incident_images'),[]);
 assert.deepEqual(calls,['POST','GET','DELETE']);
});

test('failed incident upload or metadata save removes uploaded images and the report',async t=>{
 for(const failureStage of ['upload','metadata']){
  await t.test(failureStage,async()=>{
   const store=new MemoryStore(),storage=new MemoryStorage(),failure=new Error(`${failureStage} unavailable`);
   services.configureServices(store,storage,{iterations:1000});await seedStore(store);
   const account=(await services.svcRegister(adminForm)).account;
   await services.svcAddArea(account,'Dock');
   let uploads=0;
   if(failureStage==='upload'){
    const save=storage.save.bind(storage);
    storage.save=async(...args)=>{if(++uploads===2)throw failure;await save(...args);};
   }else{
    const setDoc=store.setDoc.bind(store);
    store.setDoc=async(collection,...args)=>{if(collection==='incident_images')throw failure;await setDoc(collection,...args);};
   }
   const bytes=Buffer.from([137,80,78,71,13,10,26,10]),image={name:'photo.png',type:'image/png',size:bytes.length,base64:bytes.toString('base64')};
   await assert.rejects(services.svcSaveIncident(account,{title:'Pallet fell',type:'Injury',severity:'Low',location:'Dock',occurredAt:'2026-10-05T09:30',description:'A pallet fell.'},[image,image]),error=>error===failure);
   assert.equal(storage.files.size,0);
   assert.deepEqual(await store.list('incidents'),[]);
   assert.deepEqual(await store.list('incident_images'),[]);
  });
 }
});

test('inactive employee status persists, appears in reports, and excludes attendance entry',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'2',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password4'});
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'W-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker1@example.com',role:'NORMAL_USER',password:'password3',reportingLine:'TL-1'});
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'W-2',employeeName:'Worker Two',telephone:'3',contactEmail:'worker2@example.com',role:'NORMAL_USER',password:'password5',reportingLine:'TL-1'});
 const leader=(await services.svcLogin('TL-1','password4',false)).account;
 const update={employeeNumber:'W-1',employeeName:'Worker One',role:'NORMAL_USER',isActive:false};
 await assert.rejects(services.svcUpdateEmployee(rootAccount,'W-1',update),error=>error.appMessage==='Enter a reason for marking this employee inactive.');
 const inactive=await services.svcUpdateEmployee(rootAccount,'W-1',{...update,inactiveReason:'Employment ended'});
 assert.equal(inactive.isActive,false);
 assert.equal(inactive.inactiveReason,'Employment ended');
 assert.deepEqual((await services.svcListAttendance(leader,'2026-11-10','08:00',false)).map(employee=>employee.employeeNumber),['W-2']);
 await assert.rejects(
  services.svcSaveAttendance(leader,[{employeeNumber:'W-1',date:'2026-11-10',time:'08:00',status:'P'}]),
  error=>error.appMessage==='The allocated employee list changed. Refresh the attendance form and try again.'
 );
 const report=await services.svcEmployeeReport(rootAccount,'W-1');
 assert.equal(report.employee.isActive,false);
 assert.equal(report.employee.inactiveReason,'Employment ended');
 const active=await services.svcUpdateEmployee(rootAccount,'W-1',{...update,isActive:true,inactiveReason:'old reason'});
 assert.equal(active.isActive,true);
 assert.equal(active.inactiveReason,'');
 assert.deepEqual((await services.svcListAttendance(leader,'2026-11-10','08:00',false)).map(employee=>employee.employeeNumber),['W-1','W-2']);
});
test('Super Admin username edits preserve employee IDs and active sessions',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'N-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker1@example.com',role:'NORMAL_USER',password:'password3'});
 const workerSession=await services.svcLogin('N-1','password3',false);
 const updated=await services.svcUpdateEmployee(rootAccount,'N-1',{employeeNumber:'N-1',username:'worker-login',employeeName:'Worker One',telephone:'1',role:'NORMAL_USER'});
 assert.equal(updated.username,'WORKER-LOGIN');
 assert.equal(updated.employeeNumber,'N-1');
 assert.equal((await services.svcAccountForToken(workerSession.token)).username,'WORKER-LOGIN');
 assert.equal((await services.svcLogin('WORKER-LOGIN','password3',false)).account.employeeNumber,'N-1');
 await assert.rejects(services.svcLogin('N-1','password3',false),error=>error.code===401);
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'2',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password4'});
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'N-2',employeeName:'Worker Two',telephone:'3',contactEmail:'worker2@example.com',role:'NORMAL_USER',password:'password5',reportingLine:'TL-1'});
 const leader=(await services.svcLogin('TL-1','password4',false)).account;
 await assert.rejects(services.svcUpdateEmployee(leader,'N-2',{employeeNumber:'N-2',username:'OTHER-LOGIN',employeeName:'Worker Two',telephone:'3',role:'NORMAL_USER'}),error=>error.code===403&&error.appMessage==='Only Super Admins can change usernames.');
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'M-1',employeeName:'Manager One',telephone:'4',contactEmail:'manager@example.com',role:'MANAGER',password:'password6'});
 const manager=(await services.svcLogin('M-1','password6',false)).account;
 await assert.rejects(services.svcUpdateEmployee(manager,'N-1',{employeeNumber:'N-1',username:'NEW-LOGIN',employeeName:'Worker One',telephone:'1',role:'NORMAL_USER'}),error=>error.code===403);
});
test('employee creation identifies the missing required field without changing import rules',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 const form={employeeNumber:'N-1',username:'N-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker1@example.com',role:'NORMAL_USER',password:'password3'};
 for(const [field,message] of [
  ['employeeNumber','Employee number is required.'],
  ['username','Username is required.'],
  ['employeeName','Full name is required.'],
  ['password','Passwords must be at least 8 characters.']
 ]){
  await assert.rejects(services.svcCreateEmployee(rootAccount,{...form,[field]:'   '}),error=>error.code===400&&error.appMessage===message);
  assert.equal(await store.getDoc('employees','N-1'),null);
 }
 await services.svcCreateEmployee(rootAccount,form);
 assert.equal((await store.getDoc('employees','N-1')).employee_name,'Worker One');
 const imported=await services.svcImportEmployees(rootAccount,[{row:2,employeeNumber:'N-2',employeeName:'Imported Worker'}]);
 assert.equal(imported.created,1);
 assert.deepEqual(imported.errors,[]);
});
test('employee creation allows optional telephone and email but validates provided emails',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 const form={employeeNumber:'N-1',username:'N-1',employeeName:'Worker One',role:'NORMAL_USER',password:'password3'};
 await assert.rejects(services.svcCreateEmployee(rootAccount,{...form,contactEmail:'invalid-email'}),error=>error.appMessage==='Enter a valid email address.');
 for(const [number,contacts] of [
  ['N-1',{}],
  ['N-2',{telephone:'   ',contactEmail:'   '}],
  ['N-3',{telephone:'123',contactEmail:''}],
  ['N-4',{telephone:'',contactEmail:'worker4@example.com'}]
 ]){
  await services.svcCreateEmployee(rootAccount,{...form,employeeNumber:number,username:number,...contacts});
  const employee=await store.getDoc('employees',number);
  assert.equal(employee.telephone,contacts.telephone?.trim()||null);
  assert.equal(employee.contact_email,contacts.contactEmail?.trim()||null);
 }
});
test('employee creation accepts an editable username and defaults blank values to the employee number',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 await assert.rejects(services.svcCreateEmployee(rootAccount,{employeeNumber:'N-0',username:'',employeeName:'Blank Username',telephone:'1',contactEmail:'blank@example.com',role:'NORMAL_USER',password:'password2'}),error=>error.appMessage==='Username is required.');
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'N-1',username:'  worker-login  ',employeeName:'Worker One',telephone:'1',contactEmail:'worker1@example.com',role:'NORMAL_USER',password:'password3'});
 const custom=(await services.svcLogin('WORKER-LOGIN','password3',false)).account;
 assert.equal(custom.username,'WORKER-LOGIN');
 assert.equal(custom.employeeNumber,'N-1');
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'N-2',employeeName:'Worker Two',telephone:'2',contactEmail:'worker2@example.com',role:'NORMAL_USER',password:'password4'});
 assert.equal((await services.svcLogin('N-2','password4',false)).account.username,'N-2');
 await assert.rejects(services.svcCreateEmployee(rootAccount,{employeeNumber:'N-3',username:'worker-login',employeeName:'Worker Three',telephone:'3',contactEmail:'worker3@example.com',role:'NORMAL_USER',password:'password5'}),error=>error.code===409);
});
test('GR Activity uploads deduplicate complete rows and search by text and date',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 const item={row:2,time:'21/10/2026 11:22',type:'Stock Received',booking:'92775',productCode:'HEL6PG013114-411',product:'Knock Sensor',bay:'Bay44',userName:'',operatorName:'Matthew Baker',bookingLineNo:'34',quantityBooked:'1',quantityReceived:'1',lpn:'D660402'};
 assert.deepEqual(await services.svcImportGrActivity(admin,[item,item]),{created:1,duplicates:1,errorCount:0,errors:[]});
  assert.deepEqual(await services.svcImportGrActivity(admin,[item]),{created:0,duplicates:1,errorCount:0,errors:[]});
 const result=await services.svcSearchGrActivity(admin,'Matthew','2026-10-21','2026-10-21',0);
 assert.equal(result.total,1);assert.equal(result.records[0].booking,'92775');
 assert.equal((await services.svcSearchGrActivity(admin,'Matthew','2026-10-20','2026-10-20',0)).total,0);
});
test('team leaders can only use operator productivity reports for employees assigned to them',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const rootAccount=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcAddShift(rootAccount,'Day','06:00-14:00');
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'W-1',employeeName:'Worker One',telephone:'2',contactEmail:'worker1@example.com',role:'NORMAL_USER',password:'password3',shift:'Day',reportingLine:'Lead One (TL-1)'});
 await services.svcCreateEmployee(rootAccount,{employeeNumber:'W-2',employeeName:'Worker Two',telephone:'3',contactEmail:'worker2@example.com',role:'NORMAL_USER',password:'password4',shift:'Day'});
 const leader=(await services.svcLogin('TL-1','password2',false)).account;
 for(const [id,number,name] of [['p-1','W-1','Worker One'],['p-2','W-2','Worker Two']]) await store.setDoc('productivity',id,{id,activity_time:'10/10/2026 08:00:00',activity_date:'2026-10-10',employee_number:number,employee_name:name,movement_id:'M-'+number,movement_type:'Put Away',action:'MovementCompleted'});
 for(const [id,name,number] of [['g-1','Worker One','W-1'],['g-2','Worker Two','W-2']]) await store.setDoc('gr_activity',id,{id,activity_time:'10/10/2026 08:00:00',operator_name:name,user_name:number,lpn:'LPN-'+number,activity_type:'Stock Received'});
 assert.deepEqual((await services.svcSuggestOperatorProductivityEmployees(leader,'worker')).map(employee=>employee.number),['W-1']);
 assert.deepEqual((await services.svcSuggestGrActivityEmployees(leader,'worker')).map(employee=>employee.number),['W-1']);
 assert.equal((await services.svcOperatorProductivity(leader,'2026-10-10','2026-10-10','W-1')).hourlyCounts.every(row=>row.employee_number==='W-1'),true);
 assert.equal((await services.svcGrActivityOperatorProductivity(leader,'2026-10-10','2026-10-10','W-1')).movementCountDetails.every(row=>row.employee_number==='W-1'),true);
 await assert.rejects(services.svcOperatorProductivity(leader,'2026-10-10','2026-10-10','W-2'),e=>e.code===403);
 await assert.rejects(services.svcGrActivityOperatorProductivity(leader,'2026-10-10','2026-10-10','W-2'),e=>e.code===403);
 await assert.rejects(services.svcOperatorProductivity(leader,'2026-10-10','2026-10-10','*'),e=>e.code===403);
});
test('GR Activity import batch retries return the saved totals without adding duplicates',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 const item={row:2,time:'21/10/2026 11:22',type:'Stock Received',booking:'92775',productCode:'SKU',product:'Item',bay:'Bay44',userName:'',operatorName:'Worker',bookingLineNo:'34',quantityBooked:'1',quantityReceived:'1',lpn:'LPN-1'};
 const result=await services.svcImportGrActivity(admin,[item],'upload-1:0');
 assert.deepEqual(result,{created:1,duplicates:0,errorCount:0,errors:[]});
 assert.deepEqual(await services.svcImportGrActivity(admin,[item],'upload-1:0'),result);
 assert.equal((await services.svcSearchGrActivity(admin,'Worker')).total,1);
 await assert.rejects(services.svcImportGrActivity(admin,[{...item,lpn:'LPN-2'}],'upload-1:0'),error=>error.code===409);
});
test('productivity import batch retries preserve employee and row totals',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 const item={row:2,time:'21/10/2026 11:22',employeeNumber:'W-1',employeeName:'Worker One',movement:'M-1',movementType:'Put Away',action:'MovementCompleted',description:'',productCode:'SKU',product:'Item',fromLocation:'A',toLocation:'B',lpn:'LPN-1',qtyToMove:'1',qtyMoved:'1'};
 const result=await services.svcImportProductivity(admin,[item],'upload-2:0');
 assert.deepEqual(result,{created:1,duplicates:0,employeesCreated:1,errorCount:0,errors:[]});
 assert.deepEqual(await services.svcImportProductivity(admin,[item],'upload-2:0'),result);
 assert.equal((await services.svcSearchProductivity(admin,'M-1')).total,1);
});
test('bulk GR Activity imports accept more than the former 250-row request limit',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 const items=Array.from({length:300},(_,index)=>({row:index+2,time:'21/10/2026 11:22',type:'Stock Received',booking:String(index),productCode:'SKU',product:'Item',bay:'Bay 1',userName:'',operatorName:'Worker',bookingLineNo:String(index),quantityBooked:'1',quantityReceived:'1',lpn:`LPN-${index}`}));
 const imported=await services.svcImportGrActivity(admin,items);
 assert.deepEqual(imported,{created:300,duplicates:0,errorCount:0,errors:[]});
 const repeated=await services.svcImportGrActivity(admin,items);
 assert.deepEqual(repeated,{created:0,duplicates:300,errorCount:0,errors:[]});
});
test('GR Activity productivity counts unique employee LPNs and measures intervals between their first timestamps',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','worker-1',{username:'worker-1',employee_number:'W-1',employee_name:'GR Worker',user_role:'NORMAL_USER',reporting_line:'TL-1',shift:'Day',shift_time:'06:00-14:00'});
 const event=(id,time,lpn,bay)=>({id,activity_time:time,activity_date:'2026-10-21',activity_type:'Stock Received',operator_name:'GR Worker',user_name:'',lpn,bay});
 for(const row of [event('a','21/10/2026 06:30','L1','Bay A'),event('b','21/10/2026 06:40','L1','Bay B'),event('c','21/10/2026 07:30','L2','Bay A'),event('d','21/10/2026 08:00','L3','Bay C')]) await store.setDoc('gr_activity',row.id,row);
 const suggestions=await services.svcSuggestGrActivityEmployees(admin,'GR Worker');
 assert.equal(suggestions[0].number,'W-1');
 const data=await services.svcGrActivityOperatorProductivity(admin,'2026-10-21','2026-10-21','W-1');
 assert.equal(data.hourlyCounts[0].hours.reduce((sum,count)=>sum+count,0),3);
 assert.deepEqual(data.bayCounts,[{bay:'Bay A',count:2},{bay:'Bay C',count:1}]);
 assert.equal(data.movementDurationDetails.length,2);
 assert.equal(data.movementDurationDetails[0].start_at,'21/10/2026 06:30');
 assert.equal(data.movementDurationDetails[0].end_at,'21/10/2026 07:30');
 assert.equal(data.movementDurationDetails[0].duration_seconds,3600);
});
test('GR Processing dashboard applies GR unique-LPN, assigned-shift, quantity, and interval logic across employees',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','worker-1',{username:'worker-1',employee_number:'W-1',employee_name:'GR Worker',user_role:'NORMAL_USER',reporting_line:'TL-1',shift:'Day',shift_time:'06:00-14:00'});
 const event=(id,time,lpn,quantity,bay='Bay A')=>({id,activity_time:time,activity_date:time.slice(6,10)+'-'+time.slice(3,5)+'-'+time.slice(0,2),activity_type:'Stock Received',operator_name:'GR Worker',user_name:'',lpn,quantity_received:String(quantity),bay});
 for(const row of [
  event('a','20/10/2026 06:10','OLD',5),
  event('b','21/10/2026 06:30','L1',1),
  event('c','21/10/2026 06:40','L1',9,'Bay B'),
  event('d','21/10/2026 07:30','L2',2),
  event('e','21/10/2026 08:00','L3',3)
 ]) await store.setDoc('gr_activity',row.id,row);
 const data=await services.svcGrActivityProductivityReport(admin,'2026-10-21');
 assert.equal(data.operators.length,1);
 assert.equal(data.operators[0].totalCount,3);
 assert.equal(data.operators[0].totalQty,6);
 assert.deepEqual(data.operators[0].hours[6],{count:1,qty:1});
 assert.deepEqual(data.operators[0].hours[7],{count:1,qty:2});
 assert.deepEqual(data.operators[0].hours[8],{count:1,qty:3});
 assert.equal(data.hourTotals[6].count,1);
 assert.equal(data.daily.find(row=>row.date==='2026-10-20').count,1);
 assert.equal(data.daily.find(row=>row.date==='2026-10-21').count,3);
 assert.equal(data.idealTimeByHour[6],3600);
 assert.equal(data.idealTimeByHour[7],1800);
 assert.equal(data.idealTimeByOperator[0].hours[6].count,1);
 const filtered=await services.svcGrActivityProductivityReport(admin,'2026-10-21',{teamLeader:'TL-1',shiftType:'Day',startHour:7,endHour:7});
 assert.equal(filtered.operators[0].totalCount,1);
 assert.equal(filtered.operators[0].hours[7].qty,2);
 assert.equal(filtered.hourTotals[6].count,0);
 assert.equal(filtered.idealTimeByHour[6],0);
 assert.equal(filtered.idealTimeByHour[7],1800);
});
test('movement productivity report applies leader, shift, status, and hour filters to Count and Qty',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const admin=(await services.svcRegister(adminForm)).account;
 const scan=store.scan.bind(store);let productivityRowsScanned=0;
 store.scan=async function*(collection,...args){for await(const row of scan(collection,...args)){if(collection==='productivity')productivityRowsScanned++;yield row;}};
 await store.setDoc('employees','tl-1',{username:'tl-1',employee_number:'TL-1',employee_name:'Lead One',user_role:'TEAM_LEADER'});
 await store.setDoc('employees','tl-2',{username:'tl-2',employee_number:'TL-2',employee_name:'Lead Two',user_role:'TEAM_LEADER'});
 await store.setDoc('employees','worker-1',{username:'worker-1',employee_number:'W-1',employee_name:'Worker One',user_role:'NORMAL_USER',reporting_line:'TL-1',shift:'Day',shift_time:'06:00-14:00'});
 await store.setDoc('employees','worker-2',{username:'worker-2',employee_number:'W-2',employee_name:'Worker Two',user_role:'NORMAL_USER',reporting_line:'TL-2',shift:'Day',shift_time:'06:00-14:00'});
 await store.setDoc('employees','worker-3',{username:'worker-3',employee_number:'W-3',employee_name:'Worker Three',user_role:'NORMAL_USER',reporting_line:'TL-2',shift:'Day',shift_time:'06:00-14:00'});
 const event=(id,number,name,time,action,qty,movementId,movementType='Put Away')=>({id,employee_number:number,employee_name:name,movement_id:movementId,movement_type:movementType,activity_date:'2026-10-16',activity_time:time,action,qty_moved:qty});
 for(const row of [
  {...event('a','W-1','Worker One','15/10/2026 07:30','MovementCompleted',2,'P-1','Replenishment'),activity_date:'2026-10-15'},
  event('b','W-1','Worker One','16/10/2026 07:05','MovementStarted',2,'P-2'),
  event('c','W-1','Worker One','16/10/2026 07:15','MovementPartMoved',4,'P-2'),
  event('d','W-1','Worker One','16/10/2026 07:20','MovementCompleted',3,'P-2'),
  event('e','W-1','Worker One','16/10/2026 07:45','MovementCompleted',7,'R-1','Replenishment'),
  event('f','W-1','Worker One','16/10/2026 07:50','MovementAbandoned',2,'T-1','Transfer'),
  event('g','W-2','Worker Two','16/10/2026 07:30','MovementCompleted',9,'P-3'),
  event('h','W-3','Worker Three','16/10/2026 06:29','MovementStarted',1,'P-4'),
  event('m','W-3','Worker Three','16/10/2026 06:30','MovementCompleted',1,'P-4'),
  event('i','W-3','Worker Three','16/10/2026 06:42','MovementStarted',1,'P-5'),
  event('j','W-3','Worker Three','16/10/2026 06:45','MovementCompleted',1,'P-5'),
  event('k','W-3','Worker Three','16/10/2026 06:53','MovementStarted',1,'P-6'),
  event('l','W-3','Worker Three','16/10/2026 06:54','MovementCompleted',1,'P-6')
 ]) await store.setDoc('productivity',row.id,row);
 await services.svcProductivityDashboard(admin,'2026-10-16','2026-10-16');
 assert.equal(productivityRowsScanned,13);
 const result=await services.svcMovementProductivityReport(admin,'2026-10-16',{teamLeader:'TL-1',shiftType:'Day',activityStatuses:['MovementPartMoved','MovementCompleted'],startHour:7,endHour:7});
 assert.equal(productivityRowsScanned,26);
 assert.ok(result.activityStatuses.includes('MovementCompleted'));
 assert.ok(result.activityStatuses.includes('MovementStarted'));
 assert.equal(result.operators.length,1);
 assert.equal(result.operators[0].employeeNumber,'W-1');
 assert.deepEqual(result.operators[0].hours[7],{count:2,qty:16});
 assert.equal(result.operators[0].totalCount,2);
 assert.equal(result.operators[0].totalQty,16);
 assert.deepEqual(result.daily.filter(day=>day.count),[{date:'2026-10-15',count:1},{date:'2026-10-16',count:2}]);
 assert.equal(result.scannerIdealTimeByHour.length,24);
 assert.equal(result.scannerIdealTimeByHour[6],720);
 const workerIdealTime=result.scannerIdealTimeByOperator.find(operator=>operator.employeeNumber==='W-3');
 assert.equal(workerIdealTime.hours[6].count,1);
 assert.equal(workerIdealTime.hours[6].seconds,720);
 assert.equal(workerIdealTime.hours[7].count,0);
 assert.equal(result.scannerIdealTimeByOperator.reduce((total,operator)=>total+operator.hours[6].seconds,0),result.scannerIdealTimeByHour[6]);
 const completedOnly=await services.svcMovementProductivityReport(admin,'2026-10-16',{teamLeader:'TL-1',shiftType:'Day',activityStatuses:['MovementCompleted'],startHour:7,endHour:7});
 assert.equal(completedOnly.operators[0].totalCount,2);
 assert.equal(completedOnly.operators[0].totalQty,16);
});
test('PBKDF2 hash matches the original HTA implementation',()=>{
 // Expected hash recorded from the original HTA util.js/crypto.js before that app was retired.
 const salt='00112233445566778899aabbccddeeff',pw='Pässword🧪';assert.equal(passwordHash(pw,salt,1000),'fb0ad0f13d0ba8fbc8fb263cdaba762d0546b6dd75f1fabc39df4ab0ca7b0988');
});
test('HTTP RPC contract returns tokens, guards auth, and maps service errors',async t=>{
 const app=await createApp({storeMode:'memory',iterations:1000}),server=app.listen(0);t.after(()=>server.close());await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const request=(name,args=[],token)=>fetch(`${base}/api/rpc/${name}`,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify({args})});
 let res=await request('svcRegister',[adminForm]);assert.equal(res.status,404);const bootstrap=await services.svcRegister(adminForm);assert.equal(bootstrap.account.role,'SUPER_ADMIN');const token=bootstrap.token;assert.ok(await services.svcAccountForToken(token));
 res=await request('svcCreateEmployee',[{username:'STAFF-1',employeeNumber:'STAFF-1',employeeName:'Staff Created',role:'NORMAL_USER',password:'password1'}],token);assert.equal(res.status,200);
 res=await request('svcLogin',['STAFF-1','password1',false]);assert.equal(res.status,200);
 res=await request('svcListAreas');assert.equal(res.status,401);assert.deepEqual(await res.json(),{error:'Your session has expired. Please sign in again.',code:401});
 res=await request('svcAddArea',[''],token);const errorBody=await res.json();assert.equal(res.status,400,JSON.stringify(errorBody));assert.deepEqual(errorBody,{error:'Enter a warehouse area name.',code:400});
  res=await request('svcAddLocationType',['Bulk'],token);assert.equal(res.status,200);assert.equal((await res.json()).result.name,'Bulk');
  res=await request('svcListLocationTypes',[],token);assert.equal(res.status,200);assert.equal((await res.json()).result[0].name,'Bulk');
  res=await request('svcAddLocation',[{locationCode:'LOC-1',locationType:'Staging',area:'North'}],token);assert.equal(res.status,200,JSON.stringify(await res.clone().json()));
  res=await request('svcListLocations',[],token);assert.equal(res.status,200);assert.equal((await res.json()).result[0].locationCode,'LOC-1');
  res=await request('svcUpdateLocation',['loc-1',{locationCode:'LOC-2',locationType:'Picking',area:'South'}],token);assert.equal(res.status,200);assert.equal((await res.json()).result.locationCode,'LOC-2');
  res=await request('svcListLocations',[],token);assert.equal(res.status,200);assert.equal((await res.json()).result[0].locationCode,'LOC-2');
 res=await request('svcDashboardSummary',[],token);assert.equal(res.status,200);assert.equal((await res.json()).result.employees,2);
  res=await request('svcGrActivityProductivityReport',['2026-10-21'],token);assert.equal(res.status,200);assert.equal((await res.json()).result.idealTimeByHour.length,24);
 });
test('Planning Model Metrics can be added and updated with duplicate and role checks',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const root=(await services.svcRegister(adminForm)).account;
 assert.deepEqual(await services.svcListPlanningModelMetrics(),[]);
 await services.svcAddPlanningModelMetric(root,'Pallet capacity');
 let metrics=await services.svcListPlanningModelMetrics();
 assert.equal(metrics.length,1);assert.equal(metrics[0].name,'Pallet capacity');
 await assert.rejects(services.svcAddPlanningModelMetric(root,'PALLET CAPACITY'),error=>error.code===409);
 await services.svcUpdatePlanningModelMetric(root,metrics[0].id,'Container throughput');
 metrics=await services.svcListPlanningModelMetrics();
 assert.equal(metrics.length,1);assert.equal(metrics[0].name,'Container throughput');
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Worker',telephone:'1',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3'});
 const worker=(await services.svcLogin('N-1','password3',false)).account;
 await assert.rejects(services.svcAddPlanningModelMetric(worker,'Restricted'),error=>error.code===403);
 await assert.rejects(services.svcUpdatePlanningModelMetric(worker,metrics[0].id,'Restricted'),error=>error.code===403);
 await assert.rejects(services.svcDeletePlanningModelMetric(worker,metrics[0].id),error=>error.code===403);
 await services.svcDeletePlanningModelMetric(root,metrics[0].id);
 assert.deepEqual(await services.svcListPlanningModelMetrics(),[]);
});

test('Planning Model Metric order inserts, reorders, and compacts after deletion',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const root=(await services.svcRegister(adminForm)).account;
 const firstId=await services.svcAddPlanningModelMetric(root,'First',1);
 const secondId=await services.svcAddPlanningModelMetric(root,'Second',2);
 const thirdId=await services.svcAddPlanningModelMetric(root,'Third',2);
 let metrics=await services.svcListPlanningModelMetrics();
 assert.deepEqual(metrics.map(metric=>[metric.name,metric.order]),[['First',1],['Third',2],['Second',3]]);
 await services.svcUpdatePlanningModelMetric(root,secondId,'Second',1);
 metrics=await services.svcListPlanningModelMetrics();
 assert.deepEqual(metrics.map(metric=>[metric.name,metric.order]),[['Second',1],['First',2],['Third',3]]);
 await services.svcDeletePlanningModelMetric(root,firstId);
 metrics=await services.svcListPlanningModelMetrics();
 assert.deepEqual(metrics.map(metric=>[metric.name,metric.order]),[['Second',1],['Third',2]]);
 assert.ok(thirdId);
});

test('Planning Model loads attendance planned counts for the selected leaders and reporting windows',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcCreateEmployee(root,{employeeNumber:'W-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3',reportingLine:'TL-1'});
 await services.svcAddPlanningModelMetric(root,'Holiday headcount');
 await services.svcAddPlanningModelMetric(root,'Daily absence');
 const metrics=await services.svcListPlanningModelMetrics(),holiday=metrics.find(metric=>metric.name==='Holiday headcount'),absence=metrics.find(metric=>metric.name==='Daily absence');
 const now=new Date(),todayKey=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
 const previous=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1),previousKey=`${previous.getFullYear()}-${String(previous.getMonth()+1).padStart(2,'0')}-${String(previous.getDate()).padStart(2,'0')}`;
 await store.setDoc('attendance','holiday-row',{id:'holiday-row',employee_number:'W-1',team_leader_number:'TL-1',attendance_date:todayKey,attendance_time:'08:00',attendance_status:'H'});
 await store.setDoc('attendance','absence-row',{id:'absence-row',employee_number:'W-1',team_leader_number:'TL-1',attendance_date:previousKey,attendance_time:'08:00',attendance_status:'AA'});
 const result=await services.svcPlanningModel(root,`${previousKey}T00:00`,`${todayKey}T23:59`,['TL-1'],{[holiday.id]:'Today',[absence.id]:'Previous Day'});
 assert.equal(result.metrics.find(metric=>metric.id===holiday.id).plannedScheduled,1);
 assert.equal(result.metrics.find(metric=>metric.id===absence.id).plannedScheduled,1);
 await assert.rejects(services.svcPlanningModel((await services.svcLogin('W-1','password3',false)).account,`${previousKey}T00:00`,`${todayKey}T23:59`,['TL-1'],{}),error=>error.code===403);
});
test('incident categories are database-backed, editable, and protected from deletion while in use',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'W-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3'});
 const worker=(await services.svcLogin('W-1','password3',false)).account;
 await services.svcAddArea(root,'Dock');
 let categories=await services.svcListIncidentCategories(root);
 const nearMiss=categories.find(category=>category.name==='Near miss');
 assert.ok(nearMiss);
 const id=await services.svcSaveIncident(worker,{title:'Close call',type:'Near miss',severity:'Low',location:'Dock',occurredAt:'2026-10-05T10:00',description:'A close call.'},[]);
 await services.svcUpdateIncidentCategory(root,nearMiss.id,'Close call');
 categories=await services.svcListIncidentCategories(root);
 assert.ok(categories.some(category=>category.name==='Close call'));
 assert.equal((await services.svcListIncidents(worker)).find(incident=>incident.id===id).type,'Close call');
 await assert.rejects(services.svcDeleteIncidentCategory(root,nearMiss.id),error=>error.appMessage.includes('used by incident reports'));
 const newId=await services.svcAddIncidentCategory(root,'Loading bay issue');
 await assert.rejects(services.svcAddIncidentCategory(root,' loading bay issue '),error=>error.code===409);
 await services.svcDeleteIncidentCategory(root,newId);
 await assert.rejects(services.svcAddIncidentCategory(worker,'Worker category'),error=>error.code===403);
});
test('Planning Model loads system-counted movements and saves manual cells per selected scope',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);
 const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcCreateEmployee(root,{employeeNumber:'W-1',employeeName:'Worker One',telephone:'1',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3',reportingLine:'TL-1'});
 const names=['Put-away completed','Replenishments completed','Lines processed','Units processed','Planned lines'];
 for(const name of names)await services.svcAddPlanningModelMetric(root,name);
 const metrics=await services.svcListPlanningModelMetrics(),byName=new Map(metrics.map(metric=>[metric.name,metric]));
 const today=new Date(),date=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
 const addEvent=async(id,movementId,type,action,qty)=>store.setDoc('productivity',id,{id,activity_time:`${date} 08:15:00`,activity_date:date,employee_number:'W-1',employee_name:'Worker One',movement_id:movementId,movement_type:type,action,qty_moved:qty});
 await addEvent('pa-1','M-1','Put Away','MovementPartMoved',3);
 await addEvent('pa-2','M-1','Put Away','MovementCompleted',3);
 await addEvent('rp-1','M-2','Replenishment','MovementCompleted',5);
 const from=`${date}T00:00`,to=`${date}T23:59`,windows=Object.fromEntries(metrics.map(metric=>[metric.id,'Today']));
 let result=await services.svcPlanningModel(root,from,to,['TL-1'],windows);
 assert.equal(result.metrics.find(metric=>metric.name==='Put-away completed').plannedScheduled,1);
 assert.equal(result.metrics.find(metric=>metric.name==='Replenishments completed').plannedScheduled,1);
 assert.equal(result.metrics.find(metric=>metric.name==='Lines processed').plannedScheduled,2);
 assert.equal(result.metrics.find(metric=>metric.name==='Units processed').plannedScheduled,8);
 await services.svcSavePlanningModelValues(root,from,to,['TL-1'],windows,{
  [byName.get('Planned lines').id]:{plannedScheduled:'22',actual:'20',target:'25'},
  [byName.get('Put-away completed').id]:{actual:'4',target:'5'}
 });
 result=await services.svcPlanningModel(root,from,to,['TL-1'],windows);
 const plannedLines=result.metrics.find(metric=>metric.name==='Planned lines');
 assert.equal(plannedLines.plannedScheduled,22);
 assert.equal(plannedLines.actual,20);
 assert.equal(plannedLines.target,25);
 assert.equal(plannedLines.variance,-2);
 const putAway=result.metrics.find(metric=>metric.name==='Put-away completed');
 assert.equal(putAway.actual,4);
 assert.equal(putAway.target,5);
 assert.equal(putAway.plannedScheduled,1);
});

test('bulk import RPCs reject oversized request bodies',async t=>{
 const app=await createApp({storeMode:'memory',iterations:1000}),server=app.listen(0);t.after(()=>server.close());await new Promise(resolve=>server.once('listening',resolve));
 const body=JSON.stringify({args:['x'.repeat(5*1024*1024)]});
 const response=await fetch(`http://127.0.0.1:${server.address().port}/api/rpc/svcImportProductivity`,{method:'POST',headers:{'content-type':'application/json'},body});
 assert.equal(response.status,413);
 assert.deepEqual(await response.json(),{error:'The upload request is too large.'});
});

test('imports, role scopes, master uniqueness, and budgets retain validation rules',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await assert.rejects(services.svcDeleteEmployee(root,'WH-1'),e=>e.appMessage==='You cannot delete your own account.');
 await assert.rejects(services.svcUpdateEmployee(root,'WH-1',{employeeNumber:'WH-1',employeeName:'Alex',telephone:'555',role:'MANAGER'}),e=>e.appMessage==='At least one Super Admin must remain.');
 await services.svcCreateEmployee(root,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcCreateEmployee(root,{employeeNumber:'M-1',employeeName:'Manager One',telephone:'1',contactEmail:'manager@example.com',role:'MANAGER',password:'password3'});
 const mgr=(await services.svcLogin('M-1','password3',false)).account;
 const imported=await services.svcImportEmployees(mgr,[{row:2,employeeNumber:'N-1',employeeName:'One',role:'NORMAL_USER'},{row:3,employeeNumber:'N-1',employeeName:'Duplicate',role:'NORMAL_USER'},{row:4,employeeNumber:'N-2',employeeName:'Short',role:'NORMAL_USER',password:'short'}]);
 assert.equal(imported.created,1);assert.equal(imported.errors.length,2);assert.match(imported.errors[0],/^Row 3:/);assert.match(imported.errors[1],/^Row 4:/);
  const importedEmployee=(await services.svcLogin('N-1','N-1',false)).account;
  assert.equal(importedEmployee.username,'N-1');
  assert.equal(importedEmployee.employeeNumber,'N-1');
 await assert.rejects(services.svcAddShift(mgr,'Day','25:00-06:00'),e=>e.appMessage==='Select a start and end time for the shift.');
  const area=await services.svcAddArea(root,'Dock');await assert.rejects(services.svcAddArea(root,'dock'),e=>e.code===409);
  assert.deepEqual(await services.svcUpdateArea(root,area.id,'Receiving'),{id:area.id,name:'Receiving'});
  await assert.rejects(services.svcUpdateArea(root,area.id,'  '),e=>e.appMessage==='Enter a warehouse area name.');
  const duplicateArea=await services.svcAddArea(root,'Dispatch');
  await assert.rejects(services.svcUpdateArea(root,area.id,'dispatch'),e=>e.code===409);
  await assert.rejects(services.svcUpdateArea(root,'missing-area','Missing'),e=>e.code===404);
  const type=await services.svcAddLocationType(root,'Bulk');
  assert.deepEqual(await services.svcUpdateLocationType(root,type.id,'Bulk Storage'),{id:type.id,name:'Bulk Storage'});
  const duplicateType=await services.svcAddLocationType(root,'Goods In');
  await assert.rejects(services.svcUpdateLocationType(root,type.id,'goods in'),e=>e.code===409);
  await assert.rejects(services.svcUpdateLocationType(root,'missing-type','Missing'),e=>e.code===404);
  await assert.equal((await services.svcListAreas()).find(item=>item.id===duplicateArea.id).name,'Dispatch');
  await services.svcSaveTeamLeaderBudget(mgr,'TL-1','12','10');assert.deepEqual(await services.svcGetTeamLeaderBudget(mgr,'TL-1'),{leaderNumber:'TL-1',budget:'12',revised:'10',updatedAt:(await store.getDoc('team_leader_budgets','TL-1')).updated_at});
 await assert.rejects(services.svcSaveTeamLeaderBudget(mgr,'TL-1','-1','10'),e=>e.appMessage==='Budget head count must be a whole number of 0 or more.');
  await assert.rejects(services.svcDeleteTeamLeaderBudget((await services.svcLogin('N-1','N-1',false)).account,'TL-1'),e=>e.code===403);
  await services.svcDeleteTeamLeaderBudget(mgr,'TL-1');
  assert.equal(await store.getDoc('team_leader_budgets','TL-1'),null);
  await assert.rejects(services.svcDeleteTeamLeaderBudget(mgr,'TL-1'),e=>e.code===404);
});
test('locations use their own collection, validate imports, reject duplicates, and enforce manager access',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const first=await services.svcAddLocation(root,{locationCode:'AR18P1',locationType:'Put Away / Replen Staging',area:'Hazardous Storage'});
 assert.deepEqual(first,{id:'ar18p1',locationCode:'AR18P1',locationType:'Put Away / Replen Staging',area:'Hazardous Storage'});
 assert.equal((await store.getDoc('locations','ar18p1')).location_code,'AR18P1');
 assert.equal(await store.getDoc('warehouse_areas','ar18p1'),null);
 await assert.rejects(services.svcAddLocation(root,{locationCode:'ar18p1',locationType:'Different',area:'Another'}),e=>e.code===409);
 const imported=await services.svcImportLocations(root,[
  {row:2,locationCode:'AR19D1',locationType:'Put Away / Replen Staging',area:'Hazardous Storage'},
  {row:3,locationCode:'AR18P1',locationType:'Duplicate',area:'Hazardous Storage'},
  {row:4,locationCode:'',locationType:'Missing code',area:'Hazardous Storage'}
 ]);
 assert.equal(imported.created,1);assert.equal(imported.errors.length,2);assert.match(imported.errors[0],/^Row 3:/);assert.match(imported.errors[1],/^Row 4:/);
  const updated=await services.svcUpdateLocation(root,first.id,{locationCode:'AR18P2',locationType:'Put Away',area:'Dock'});
  assert.equal(updated.id,'ar18p2');assert.equal(updated.area,'Dock');
  assert.equal(await store.getDoc('locations','ar18p1'),null);
  assert.equal((await store.getDoc('locations','ar18p2')).location_code,'AR18P2');
  await assert.rejects(services.svcUpdateLocation(root,'ar18p2',{locationCode:'AR19D1',locationType:'Conflict',area:'Dock'}),e=>e.code===409);
 assert.equal((await services.svcListLocations(root)).length,2);
 const largeImport=await services.svcImportLocations(root,Array.from({length:1001},(_,index)=>({row:index+5,locationCode:'BULK-'+index,locationType:'Picking',area:'Bulk'})));
 assert.equal(largeImport.created,1001);assert.equal(largeImport.errorCount,0);
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Worker',telephone:'2',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3'});
 const worker=(await services.svcLogin('N-1','password3',false)).account;
 await assert.rejects(services.svcListLocations(worker),e=>e.code===403);
 await assert.rejects(services.svcAddLocation(worker,{locationCode:'X1',locationType:'A',area:'B'}),e=>e.code===403);
  await assert.rejects(services.svcUpdateLocation(worker,'ar19d1',{locationCode:'X1',locationType:'A',area:'B'}),e=>e.code===403);
  await services.svcDeleteLocation(root,updated.id);
 assert.equal((await services.svcListLocations(root)).length,1002);
});
test('operator targets are seeded from the provided table and save against database location types',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});const root=(await services.svcRegister(adminForm)).account;
 for(const name of ['Goods In','Picking','Put Away / Replen Staging','Bulk','Cage Build'])await services.svcAddLocationType(root,name);
 await seedStore(store);await seedStore(store);
 const seeded=await services.svcListOperatorTargets(root);
 assert.equal(seeded.length,9);
 assert.deepEqual(seeded.find(row=>row.code==='GI to WA Pickface'),{id:'seed-1',code:'GI to WA Pickface',fromLocationType:'Goods In',toLocationType:'Picking',primaryTarget:8,secondaryTarget:null});
 assert.equal(seeded.find(row=>row.code==='WA Bulk to Staging').primaryTarget,14);
 assert.equal(seeded.find(row=>row.code==='Cage build').fromLocationType,'Cage Build');
 const created=await services.svcSaveOperatorTarget(root,'',{code:'New Route',fromLocationType:'Goods In',toLocationType:'Bulk',primaryTarget:'7.5',secondaryTarget:''});
 assert.equal(created.primaryTarget,7.5);assert.equal(created.secondaryTarget,null);
 const updated=await services.svcSaveOperatorTarget(root,created.id,{code:'New Route',fromLocationType:'Bulk',toLocationType:'Picking',primaryTarget:'9',secondaryTarget:'2'});
 assert.deepEqual(updated,{...created,fromLocationType:'Bulk',toLocationType:'Picking',primaryTarget:9,secondaryTarget:2});
 await assert.rejects(services.svcSaveOperatorTarget(root,'',{code:'new route',fromLocationType:'Goods In',toLocationType:'Bulk',primaryTarget:'1'}),error=>error.code===409);
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Worker',telephone:'1',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3'});
 const worker=(await services.svcLogin('N-1','password3',false)).account;
 await assert.rejects(services.svcListOperatorTargets(worker),error=>error.code===403);
});
test('productivity imports match employees by username and create missing normal-user records',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
  await services.svcCreateEmployee(root,{employeeNumber:'E-008',username:'P008',employeeName:'Directory Employee',telephone:'1',contactEmail:'directory@example.com',role:'NORMAL_USER',password:'password8'});
 const row=(number,name,index)=>({row:index,time:'09/10/2026 21:53:14',employeeNumber:number,employeeName:name,movement:'4365461',movementType:'Put Away',action:'MovementCompleted',description:'Movement Completed',productCode:'DREA8272',product:'Alternator',fromLocation:'WANS',toLocation:'WN18-009-F',lpn:'D591098',qtyToMove:'16',qtyMoved:'16'});
 const result=await services.svcImportProductivity(root,[row('P009','New Employee',2),row('P009','New Employee',3),row('P009','Wrong Name',4),row('P008','Spreadsheet Name',5)]);
 assert.equal(result.created,2);assert.equal(result.duplicates,2);assert.equal(result.errorCount,0);assert.equal(result.employeesCreated,1);assert.equal(result.errors.length,0);
 const reupload=await services.svcImportProductivity(root,[row('P009','New Employee',5)]);assert.equal(reupload.created,0);assert.equal(reupload.duplicates,1);
 const employee=await store.getDoc('employees','P009');assert.equal(employee.employee_name,'New Employee');assert.equal(employee.user_role,'NORMAL_USER');
 const records=await store.list('productivity');assert.equal(records.length,2);
  assert.equal(records.find(record=>record.employee_number==='E-008').employee_name,'Directory Employee');
  const matchedEmployee=await store.getDoc('employees','P008');assert.equal(matchedEmployee.employee_number,'E-008');
  const createdEmployee=await store.getDoc('employees','P009');assert.equal(createdEmployee.username,'P009');assert.equal(createdEmployee.employee_number,'P009');
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Regular User',telephone:'1',contactEmail:'regular@example.com',role:'NORMAL_USER',password:'password3'});
 const worker=(await services.svcLogin('N-1','password3',false)).account;
 await assert.rejects(services.svcImportProductivity(worker,[row('P010','Blocked User',5)]),e=>e.code===403);
});
test('productivity import aligns a mismatched username only when the spreadsheet value matches employee number',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','LEGACY-LOGIN',{username:'LEGACY-LOGIN',employee_number:'E-100',employee_name:'Legacy Worker',user_role:'NORMAL_USER'});
 await store.setDoc('employees','OTHER-LOGIN',{username:'OTHER-LOGIN',employee_number:'LEGACY-LOGIN',employee_name:'Other Worker',user_role:'NORMAL_USER'});
 await store.setDoc('sessions','legacy-session',{token_hash:'legacy-session',username:'LEGACY-LOGIN',expires_at:'2099-01-01T00:00:00.000Z'});
 const historic={id:'historic-row',activity_time:'20/10/2026 08:00:00',activity_date:'2026-10-20',employee_number:'LEGACY-LOGIN',employee_name:'Legacy Worker',movement_id:'M-OLD',movement_type:'Put Away',action:'MovementCompleted',description:'Completed',product_code:'SKU',product:'Item',from_location:'A1',to_location:'B1',lpn:'L1',qty_to_move:1,qty_moved:1,uploaded_at:'2026-10-20T08:00:00.000Z',source_row:2};
 const unrelated={...historic,id:'unrelated-row',employee_name:'Other Worker',movement_id:'M-OTHER',lpn:'L-OTHER'};
 await store.setDoc('productivity',historic.id,historic);await store.setDoc('productivity',unrelated.id,unrelated);
 const result=await services.svcImportProductivity(root,[{row:3,time:'21/10/2026 09:00:00',employeeNumber:'E-100',employeeName:'Spreadsheet Name',movement:'M-NEW',movementType:'Put Away',action:'MovementCompleted',description:'Completed',productCode:'SKU',product:'Item',fromLocation:'A1',toLocation:'B1',lpn:'L2',qtyToMove:'1',qtyMoved:'1'}]);
 assert.deepEqual(result,{created:1,duplicates:0,employeesCreated:0,errorCount:0,errors:[]});
 assert.equal(await store.getDoc('employees','LEGACY-LOGIN'),null);
 assert.equal((await store.getDoc('employees','E-100')).employee_name,'Legacy Worker');
 assert.equal((await store.getDoc('sessions','legacy-session')).username,'E-100');
 assert.equal((await store.getDoc('productivity','historic-row')).employee_number,'E-100');
 assert.equal((await store.getDoc('productivity','unrelated-row')).employee_number,'LEGACY-LOGIN');
 const replay=await services.svcImportProductivity(root,[{row:2,time:historic.activity_time,employeeNumber:'E-100',employeeName:'Legacy Worker',movement:historic.movement_id,movementType:historic.movement_type,action:historic.action,description:historic.description,productCode:historic.product_code,product:historic.product,fromLocation:historic.from_location,toLocation:historic.to_location,lpn:historic.lpn,qtyToMove:'1',qtyMoved:'1'}]);
 assert.equal(replay.created,0);assert.equal(replay.duplicates,1);assert.equal((await store.list('productivity')).length,3);
});
test('productivity duplicate index recognizes records saved before duplicate checking was added',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'P009',employeeName:'Existing Employee',telephone:'1',contactEmail:'existing@example.com',role:'NORMAL_USER',password:'password9'});
 const old={id:'older-upload',activity_time:'09/10/2026 21:53:14',employee_number:'P009',employee_name:'Existing Employee',movement_id:'4365461',movement_type:'Put Away',action:'MovementCompleted',description:'Movement Completed',product_code:'DREA8272',product:'Alternator',from_location:'WANS',to_location:'WN18-009-F',lpn:'D591098',qty_to_move:16,qty_moved:16,uploaded_at:'2026-10-11T21:53:14.000Z',source_row:2};
 await store.setDoc('productivity',old.id,old);
 const result=await services.svcImportProductivity(root,[{row:2,time:old.activity_time,employeeNumber:old.employee_number,employeeName:old.employee_name,movement:old.movement_id,movementType:old.movement_type,action:old.action,description:old.description,productCode:old.product_code,product:old.product,fromLocation:old.from_location,toLocation:old.to_location,lpn:old.lpn,qtyToMove:'16',qtyMoved:'16'}]);
 assert.equal(result.created,0);assert.equal(result.duplicates,1);assert.equal((await store.list('productivity')).length,1);
});
test('bulk productivity imports accept more than the former 250-row request limit',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const items=Array.from({length:300},(_,index)=>({row:index+2,time:'09/10/2026 21:53:14',employeeNumber:'P009',employeeName:'Bulk Worker',movement:String(index),movementType:'Put Away',action:'MovementCompleted',description:'Completed',productCode:'SKU',product:'Item',fromLocation:'A1',toLocation:'B2',lpn:`LPN-${index}`,qtyToMove:'1',qtyMoved:'1'}));
 const imported=await services.svcImportProductivity(root,items);
 assert.equal(imported.created,300);assert.equal(imported.duplicates,0);assert.equal(imported.errorCount,0);
 const repeated=await services.svcImportProductivity(root,items);
 assert.equal(repeated.created,0);assert.equal(repeated.duplicates,300);assert.equal(repeated.errorCount,0);
});
test('productivity search applies text and inclusive date filters without changing stored records',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('productivity','p1',{id:'p1',activity_time:'09/10/2026 21:53:14',activity_date:'2026-09-09',employee_number:'P009',employee_name:'Existing Employee',movement_id:'M-1',movement_type:'Put Away',action:'MovementCompleted',description:'Movement completed',product_code:'ABC',product:'Alternator',from_location:'A1',to_location:'B2',lpn:'L1',qty_to_move:2,qty_moved:2});
 await store.setDoc('productivity','p2',{id:'p2',activity_time:'09/09/2026 21:53:14',activity_date:'2026-10-09',employee_number:'P010',employee_name:'Other Worker',movement_id:'M-2',movement_type:'Picking',action:'MovementCompleted',description:'Movement completed',product_code:'XYZ',product:'Battery',from_location:'C3',to_location:'D4',lpn:'L2',qty_to_move:1,qty_moved:1});
  const result=await services.svcSearchProductivity(root,'Existing','2026-10-09','2026-10-09');
 assert.equal(result.total,1);assert.equal(result.records[0].id,'p1');assert.equal((await store.list('productivity')).length,2);
  assert.equal((await services.svcSearchProductivity(root,'alternator')).total,0);
  assert.deepEqual(await services.svcSuggestProductivity(root,'altern'),[]);
 await assert.rejects(services.svcSearchProductivity(root,'','2026-10-10','2026-10-09'),/on or before/);
});
test('productivity search paginates all matching records without truncating them',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 for(let index=0;index<205;index++){
  const id='page-'+index;
  await store.setDoc('productivity',id,{id,activity_time:'10/10/2026 10:00:00',employee_number:'P'+index,employee_name:'Worker '+index,movement_id:'M'+index,movement_type:'Picking',action:'MovementCompleted',description:'pagination marker'});
 }
 const first=await services.svcSearchProductivity(root,'pagination marker');
 const second=await services.svcSearchProductivity(root,'pagination marker','','',1);
 const last=await services.svcSearchProductivity(root,'pagination marker','','',2);
 assert.equal(first.total,205);assert.equal(first.limit,100);assert.equal(first.records.length,100);assert.equal(first.pageCount,3);
 assert.equal(second.records.length,100);assert.equal(second.page,1);assert.equal(last.records.length,5);assert.equal(last.page,2);
 assert.equal(new Set([...first.records,...second.records,...last.records].map(row=>row.id)).size,205);
 await assert.rejects(services.svcSearchProductivity(root,'','','',-1),/valid results page/);
});
test('productivity suggestions share one indexed load and match prefixes and substrings',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('productivity','suggest-1',{id:'suggest-1',employee_number:'P-AB-001',employee_name:'Abel Worker',movement_id:'Move-AB-12',movement_type:'Put Away',action:'MovementCompleted',from_location:'AB Dock',to_location:'Dock AB',lpn:'LPN-AB'});
 await store.setDoc('productivity','suggest-2',{id:'suggest-2',employee_number:'P-002',employee_name:'Cable Worker',movement_id:'XAB45',movement_type:'Replenishment',action:'MovementCompleted',from_location:'Receiving',to_location:'Dock 2',lpn:'LPN-002'});
 const scan=store.scan.bind(store);let productivityLoads=0;
 store.scan=async function*(collection,...args){if(collection==='productivity')productivityLoads++;yield* scan(collection,...args);};
 const [ab,substring,secondQuery]=await Promise.all([
  services.svcSuggestProductivity(root,'ab'),
  services.svcSuggestProductivity(root,'dock'),
  services.svcSuggestProductivity(root,'xA')
 ]);
 assert.ok(ab.includes('Abel Worker'));
 assert.ok(ab.includes('P-AB-001'));
 assert.ok(ab.includes('Dock AB'));
 assert.ok(substring.includes('AB Dock'));
 assert.ok(substring.includes('Dock AB'));
 assert.deepEqual(secondQuery,['XAB45']);
 assert.equal(productivityLoads,1,'concurrent suggestion requests share the history scan');
 await services.svcSuggestProductivity(root,'LPN');
 assert.equal(productivityLoads,1,'subsequent searches reuse the indexed suggestion cache');
});
test('productivity suggestions use database distinct values without scanning movement history',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 let loads=0;
 store.distinctValues=async(collection,fields)=>{
  loads++;assert.equal(collection,'productivity');assert.ok(fields.includes('lpn'));
  return [' \tABC aisle\t ','abc aisle','ZAB','Other'];
 };
 store.scan=async function*(){throw new Error('Autocomplete must not scan all movement rows.');};
 const [first,second]=await Promise.all([services.svcSuggestProductivity(root,'ab'),services.svcSuggestProductivity(root,'oth'),services.warmProductivitySuggestions()]);
 assert.deepEqual(first,['ABC aisle','ZAB']);
 assert.deepEqual(second,['Other']);
 assert.equal(loads,1);
});
test('employee autocomplete shares distinct identity lookups for movement and GR reports',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','W1',{username:'W1',employee_number:'W1',employee_name:'Worker One',user_role:'NORMAL_USER',shift:'Day',shift_time:'06:00-14:00'});
 const calls={productivity:0,gr_activity:0};
 store.distinctRows=async(collection)=>{
  calls[collection]++;
  return collection==='productivity'?[{employee_number:'W1',employee_name:'Worker One'}]:[{operator_name:'Worker One',user_name:'W1'}];
 };
 store.scan=async function*(){throw new Error('Employee autocomplete must not scan movement detail.');};
 const results=await Promise.all([
  services.svcSuggestOperatorProductivityEmployees(root,'worker'),
  services.svcSuggestOperatorProductivityEmployees(root,'W1'),
  services.svcSuggestGrActivityEmployees(root,'worker'),
  services.svcSuggestGrActivityEmployees(root,'W1')
 ]);
 for(const result of results){assert.equal(result[0].number,'W1');assert.equal(result[0].shiftTime,'06:00-14:00');}
 assert.deepEqual(calls,{productivity:1,gr_activity:1});
 await store.setDoc('employees','W1',{username:'W1',employee_number:'W1',employee_name:'Worker One',user_role:'NORMAL_USER',shift:'Night',shift_time:'22:00-06:00'});
 assert.equal((await services.svcSuggestOperatorProductivityEmployees(root,'W1'))[0].shiftTime,'22:00-06:00');
 assert.deepEqual(calls,{productivity:1,gr_activity:1});
});
test('productivity and GR searches preserve result parity while scanning large datasets',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const productivity=[],grActivity=[];
 for(let index=0;index<18000;index++){
  const date=index%4===0?'11/10/2026':'10/10/2026',time=`${date} ${String(index%24).padStart(2,'0')}:${String(index%60).padStart(2,'0')}:00`;
  const matches=index%3!==0;
  const productivityRow={id:`large-p-${index}`,activity_time:time,activity_date:'1999-01-01',employee_number:`P-${index}`,employee_name:`Operator ${index}`,movement_id:`M-${index}`,movement_type:'Put Away',action:'MovementCompleted',description:matches?`Needle productivity ${index}`:`unmatched productivity ${index}`,product_code:'SKU',product:'Item',from_location:'A',to_location:'B',lpn:`LPN-${index}`,qty_to_move:1,qty_moved:1};
  const grRow={id:`large-g-${index}`,activity_time:time,activity_date:index%4===0?'2026-10-11':'2026-10-10',activity_type:'Stock Received',booking:`B-${index}`,product_code:'SKU',product:'Item',bay:'Bay 1',user_name:'',operator_name:matches?`Needle operator ${index}`:`Other operator ${index}`,booking_line_no:String(index),quantity_booked:'1',quantity_received:'1',lpn:`LPN-${index}`};
  productivity.push(productivityRow);grActivity.push(grRow);
  await store.setDoc('productivity',productivityRow.id,productivityRow);
  await store.setDoc('gr_activity',grRow.id,grRow);
 }
 const scanCounts={productivity:0,gr_activity:0},scan=store.scan.bind(store);
 store.scan=async function*(collection,...args){
  for await(const row of scan(collection,...args)){if(Object.hasOwn(scanCounts,collection))scanCounts[collection]++;yield row;}
 };
 const list=store.list.bind(store);
 store.list=async(collection,filters=[])=>{
  if(Object.hasOwn(scanCounts,collection)&&!filters.length)throw new Error(`Search must not load all ${collection} rows with list().`);
  return list(collection,filters);
 };
 const compare=(a,b)=>String(b.activity_date||'').localeCompare(String(a.activity_date||''))||String(b.activity_time||'').localeCompare(String(a.activity_time||''));
 const expectedProductivity=productivity.map(row=>({...row,activity_date:services.normalizeDateText(row.activity_time)}))
  .filter(row=>row.activity_date>='2026-10-10'&&row.activity_date<='2026-10-10'&&row.description.toLowerCase().includes('needle')).sort(compare);
 const expectedGr=grActivity.filter(row=>row.activity_date>='2026-10-10'&&row.activity_date<='2026-10-10'&&row.operator_name.toLowerCase().includes('needle')).sort(compare);
 const productivityResult=await services.svcSearchProductivity(root,'NEEDLE','2026-10-10','2026-10-10',1);
 const grResult=await services.svcSearchGrActivity(root,'NEEDLE','2026-10-10','2026-10-10',1);
 assert.deepEqual(productivityResult,{records:expectedProductivity.slice(100,200),total:expectedProductivity.length,limit:100,page:1,pageCount:Math.ceil(expectedProductivity.length/100)});
 assert.deepEqual(grResult,{records:expectedGr.slice(100,200),total:expectedGr.length,limit:100,page:1,pageCount:Math.ceil(expectedGr.length/100)});
 assert.deepEqual(scanCounts,{productivity:18000,gr_activity:18000});
});
test('operator productivity suggestions refresh cached employee shift data after employee changes',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('productivity','suggestion-row',{id:'suggestion-row',activity_time:'10/10/2026 22:00:00',employee_number:'P009',employee_name:'Operator One'});
 const withoutShift=await services.svcSuggestOperatorProductivityEmployees(root,'P009');
 assert.equal(withoutShift[0].shift,'');
 assert.equal(withoutShift[0].shiftTime,'');
  await services.svcAddShift(root,'Night','22:00-06:00');
  await services.svcCreateEmployee(root,{employeeNumber:'P009',employeeName:'Operator One',telephone:'1',contactEmail:'operator@example.com',role:'NORMAL_USER',password:'password9'});
  const afterCreate=await services.svcSuggestOperatorProductivityEmployees(root,'P009');
  assert.equal(afterCreate[0].shift,'');
  await services.svcUpdateEmployee(root,'P009',{employeeNumber:'P009',employeeName:'Operator One',telephone:'1',role:'NORMAL_USER',shift:'Night'});
 const withShift=await services.svcSuggestOperatorProductivityEmployees(root,'P009');
 assert.equal(withShift[0].shift,'Night');
 assert.equal(withShift[0].shiftTime,'22:00-06:00');
});
test('operator productivity groups hourly counts and matches movement and between-movement times',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const add=async(id,time,type,action,movement,fields={})=>store.setDoc('productivity',id,{id,activity_time:'10/10/2026 '+time,activity_date:'2026-10-10',employee_number:'P009',employee_name:'Operator One',movement_id:movement,movement_type:type,action,...fields});
 await add('p-start','08:00:00','Put Away','MovementStarted','PUT-1',{from_location:'A-01',lpn:'LPN123'});
  await add('p-end','08:10:00','Put Away','MovementPartMoved','PUT-1',{from_location:'A-01',to_location:'B-02',qty_moved:3});
  await add('orphan-start','08:15:00','Put Away','MovementStarted','PUT-ORPHAN');
 await add('t-start','08:20:00','Transfer','MovementStarted','TR-1');
 await add('t-end','08:30:00','Transfer','MovementCompleted','TR-1');
 await add('r-start','08:40:00','Replenishment','MovementStarted','REP-1');
 await add('r-end','08:50:00','Replenishment','MovementPalletSplit','REP-1');
  await add('r-completed','08:50:00','Replenishment','MovementCompleted','REP-1');
 await add('shu-start','10:00:00','SHU Consolidation','MovementStarted','SHU-1');
 await add('shu-end','10:05:00','SHU Consolidation','MovementCompleted','SHU-1');
 await add('shu-end-next','10:15:00','SHU Consolidation','MovementCompleted','SHU-2');
 await store.setDoc('productivity','other-start',{id:'other-start',activity_time:'10/10/2026 09:00:00',activity_date:'2026-10-10',employee_number:'P010',employee_name:'Operator Two',movement_id:'OTHER-1',movement_type:'Put Away',action:'MovementStarted'});
 await store.setDoc('productivity','other-end',{id:'other-end',activity_time:'10/10/2026 09:05:00',activity_date:'2026-10-10',employee_number:'P010',employee_name:'Operator Two',movement_id:'OTHER-1',movement_type:'Put Away',action:'MovementCompleted'});
  await store.setDoc('locations','a-01',{id:'a-01',location_code:'A-01',normalized_location_code:'a-01',location_type:'Bulk'});
  await store.setDoc('locations','b-02',{id:'b-02',location_code:'B-02',normalized_location_code:'b-02',location_type:'Picking'});
  await store.setDoc('employees','P009',{id:'P009',employee_number:'P009',employee_name:'Master Operator',shift:'Day',shift_time:'06:00-14:00'});
  await store.setDoc('operator_targets','bulk-pick-target',{id:'bulk-pick-target',code:'Bulk-Pick',from_location_type:'Bulk',to_location_type:'Picking',primary_target_per_hr_lpn:0.5});
  await store.setDoc('operator_targets','bulk-pick-exact',{id:'bulk-pick-exact',code:'Bulk-Pick-Exact',from_location_type:'Bulk',to_location_type:'Picking',primary_target_per_hr_lpn:1});
 assert.deepEqual(await services.svcSuggestOperatorProductivityEmployees(root,'p0'),[
   {number:'P009',name:'Master Operator',shift:'Day',shiftTime:'06:00-14:00'},{number:'P010',name:'Operator Two',shift:'',shiftTime:''}
 ]);
  assert.deepEqual(await services.svcSuggestOperatorProductivityEmployees(root,'P010'),[{number:'P010',name:'Operator Two',shift:'',shiftTime:''}]);
  assert.deepEqual(await services.svcSuggestOperatorProductivityEmployees(root,'master'),[{number:'P009',name:'Master Operator',shift:'Day',shiftTime:'06:00-14:00'}]);
 const result=await services.svcOperatorProductivity(root,'2026-10-10','2026-10-10','P009');
  assert.ok(result.operatorTargetHourlyRows.length>0);
  assert.ok(result.operatorTargetHourlyRows.every(row=>row.achievedTarget>0));
  assert.deepEqual(result.operatorTargetHourlyRows.filter(row=>row.hour===8&&['Bulk-Pick','Bulk-Pick-Exact'].includes(row.code)).map(({code,proposedTarget,achievedTarget,achieved})=>({code,proposedTarget,achievedTarget,achieved})),[
    {code:'Bulk-Pick',proposedTarget:0.5,achievedTarget:1,achieved:true},
    {code:'Bulk-Pick-Exact',proposedTarget:1,achievedTarget:1,achieved:false}
  ]);
 assert.equal(result.hourlyCounts.length,4);
 assert.ok(result.hourlyCounts.every(row=>row.employee_number==='P009'));
 const byName=await services.svcOperatorProductivity(root,'2026-10-10','2026-10-10','operator one');
 assert.equal(byName.hourlyCounts.length,4);assert.ok(byName.hourlyCounts.every(row=>row.employee_number==='P009'));
 const byType=Object.fromEntries(result.hourlyCounts.map(row=>[row.movement_type,row]));
 assert.equal(byType['Put Away'].hours[8],1);assert.equal(byType.Transfer.hours[8],1);
 assert.equal(byType.Replenishment.hours[8],1);assert.equal(byType['SHU Consolidation'].hours[10],2);
 assert.equal(result.movementDurations.length,4);
 assert.ok(result.movementDurations.filter(row=>row.movement_type!=='SHU Consolidation').every(row=>row.count===1&&row.average_seconds===600));
 assert.equal(result.movementDurations.find(row=>row.movement_type==='SHU Consolidation').count,2);
 assert.equal(result.movementDurations.find(row=>row.movement_type==='SHU Consolidation').average_seconds,600);
  assert.equal(result.movementCountDetails.filter(row=>row.movement_type==='SHU Consolidation').length,2);
  assert.equal(result.movementDurationDetails.filter(row=>row.movement_type==='SHU Consolidation').length,1);
  assert.equal(result.movementDurationDetails[0].from_location_type,'Bulk');
  assert.equal(result.movementDurationDetails[0].to_location_type,'Picking');
 assert.deepEqual(
  result.movementDurationDetails.map(({movement_type,movement_id,start_at,end_at,duration_seconds,from_location,to_location,lpn,qty_moved})=>({movement_type,movement_id,start_at,end_at,duration_seconds,from_location,to_location,lpn,qty_moved})),
  [
   {movement_type:'Put Away',movement_id:'PUT-1',start_at:'10/10/2026 08:00:00',end_at:'10/10/2026 08:10:00',duration_seconds:600,from_location:'A-01',to_location:'B-02',lpn:'LPN123',qty_moved:3},
   {movement_type:'Transfer',movement_id:'TR-1',start_at:'10/10/2026 08:20:00',end_at:'10/10/2026 08:30:00',duration_seconds:600,from_location:'',to_location:'',lpn:'',qty_moved:''},
   {movement_type:'Replenishment',movement_id:'REP-1',start_at:'10/10/2026 08:40:00',end_at:'10/10/2026 08:50:00',duration_seconds:600,from_location:'',to_location:'',lpn:'',qty_moved:''},
   {movement_type:'SHU Consolidation',movement_id:'SHU-2',start_at:'10/10/2026 10:05:00',end_at:'10/10/2026 10:15:00',duration_seconds:600,from_location:'',to_location:'',lpn:'',qty_moved:''}
  ]
 );
   assert.equal(result.betweenMovements.length,1);
   assert.equal(result.betweenMovements[0].count,4);assert.equal(result.betweenMovements[0].average_seconds,1575);
   assert.equal(result.betweenMovementDetails.length,4);
   assert.ok(result.betweenMovementDetails.every(row=>row.gap_seconds!==null));
   assert.ok(!result.betweenMovementDetails.some(row=>row.next_movement_id==='PUT-1'));
   assert.deepEqual(result.betweenMovementDetails.map(({completed_at,completed_movement_type,completed_movement_id,next_at,next_action,next_movement_type,next_movement_id,gap_seconds})=>({completed_at,completed_movement_type,completed_movement_id,next_at,next_action,next_movement_type,next_movement_id,gap_seconds})),[
   {
     completed_at:'10/10/2026 08:10:00',completed_movement_type:'Put Away',completed_movement_id:'PUT-1',
     next_at:'10/10/2026 08:20:00',next_action:'MovementStarted',next_movement_type:'Transfer',next_movement_id:'TR-1',gap_seconds:600
   },
   {
     completed_at:'10/10/2026 08:30:00',completed_movement_type:'Transfer',completed_movement_id:'TR-1',
     next_at:'10/10/2026 08:40:00',next_action:'MovementStarted',next_movement_type:'Replenishment',next_movement_id:'REP-1',gap_seconds:600
    },
    {
     completed_at:'10/10/2026 08:50:00',completed_movement_type:'Replenishment',completed_movement_id:'REP-1',
     next_at:'10/10/2026 10:05:00',next_action:'MovementCompleted',next_movement_type:'SHU Consolidation',next_movement_id:'SHU-1',gap_seconds:4500
    },
    {
     completed_at:'10/10/2026 10:05:00',completed_movement_type:'SHU Consolidation',completed_movement_id:'SHU-1',
     next_at:'10/10/2026 10:15:00',next_action:'MovementCompleted',next_movement_type:'SHU Consolidation',next_movement_id:'SHU-2',gap_seconds:600
   }
  ]);
  const dashboard=await services.svcProductivityDashboard(root,'2026-10-10','2026-10-10');
  assert.equal(dashboard.totalMovements,6);
  assert.equal(dashboard.activeEmployees,2);
  assert.deepEqual(Object.fromEntries(dashboard.typeTotals.map(row=>[row.label,row.value])),{
   'Put Away':2,'Replenishment':1,'SHU Consolidation':2,'Transfer':1
  });
  assert.deepEqual(
   Object.fromEntries(dashboard.topEmployeesByType.map(({movement_type,employees})=>[
    movement_type,employees.reduce((total,employee)=>total+employee.total,0)
   ])),
   {'Put Away':2,'Replenishment':1,'SHU Consolidation':2,'Transfer':1}
  );
  assert.deepEqual(
   dashboard.idealTimeByOperator.map(({employee_number,over5Minutes,over10Minutes,highestGapSeconds})=>({
    employee_number,over5Minutes,over10Minutes,highestGapSeconds
   })),
   [{employee_number:'P009',over5Minutes:4,over10Minutes:1,highestGapSeconds:4500}]
  );
  assert.equal(dashboard.hourlyCounts[8].values.reduce((sum,count)=>sum+count,0),3);
  assert.equal(dashboard.topEmployees[0].employee_number,'P009');
  assert.equal(dashboard.topEmployees[0].total,5);
  assert.equal(dashboard.longGapEmployees[0].employee_number,'P009');
  assert.equal(dashboard.longGapEmployees[0].share,100);
  assert.equal(dashboard.longGapEmployees[0].gaps,4);
  assert.equal(dashboard.longGapCount,4);
 await assert.rejects(services.svcOperatorProductivity(root,'2026-10-10','2026-10-10'),/Select an employee/);
 await assert.rejects(services.svcOperatorProductivity(root,'2026-10-11','2026-10-10'),/on or before/);
});
test('operator productivity counts valid ending actions even when their start record is missing',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','P07915',{id:'P07915',employee_number:'P07915',employee_name:'Jyoti Jyoti',shift:'Night',shift_time:'22:00-06:00'});
 const add=async(id,time,type,action,movement)=>store.setDoc('productivity',id,{id,activity_time:`15/10/2026 ${time}`,employee_number:'P07915',employee_name:'Jyoti Jyoti',movement_id:movement,movement_type:type,action});
 await add('rep-start','22:00:00','Replenishment','MovementStarted','REP-MATCHED');
 await add('rep-end','22:01:00','Replenishment','MovementParked','REP-MATCHED');
 await add('rep-orphan-1','22:10:00','Replenishment','MovementCompleted','REP-ORPHAN-1');
 await add('rep-orphan-2','22:20:00','Replenishment','MovementPalletSplit','REP-ORPHAN-2');
 for(let index=0;index<12;index++){
  await add(`transfer-${index}`,`23:${String(index).padStart(2,'0')}:00`,'Transfer','MovementCompleted',`TR-${index}`);
 }
 const result=await services.svcOperatorProductivity(root,'2026-10-15','2026-10-15','P07915');
 const hourlyCounts=Object.fromEntries(result.hourlyCounts.map(row=>[row.movement_type,row.hours.reduce((sum,count)=>sum+count,0)]));
 const durations=Object.fromEntries(result.movementDurations.map(row=>[row.movement_type,row]));
  assert.equal(hourlyCounts.Replenishment,1);
 assert.equal(hourlyCounts.Transfer,12);
  assert.equal(durations.Replenishment.count,1);
 assert.equal(durations.Replenishment.average_seconds,60);
 assert.equal(durations.Transfer.count,12);
 assert.equal(durations.Transfer.average_seconds,null);
 assert.equal(result.movementDurationDetails.length,1);
});
test('operator productivity date filters include the selected calendar date for overnight shifts',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','P07915',{id:'P07915',employee_number:'P07915',employee_name:'Jyoti Jyoti',shift:'Night',shift_time:'22:00-06:00'});
 const add=async(id,date,time,type,action,movement)=>store.setDoc('productivity',id,{id,activity_time:`${date} ${time}`,employee_number:'P07915',employee_name:'Jyoti Jyoti',movement_id:movement,movement_type:type,action});
 await add('r-early','15/10/2026','00:15:00','Replenishment','MovementCompleted','R-1');
 await add('r-late','15/10/2026','05:15:00','Replenishment','MovementCompleted','R-2');
 await add('r-night','15/10/2026','22:15:00','Replenishment','MovementCompleted','R-3');
 await add('r-next-date','16/10/2026','02:15:00','Replenishment','MovementCompleted','R-4');
 await add('t-early','15/10/2026','00:20:00','Transfer','MovementCompleted','T-1');
 await add('t-late','15/10/2026','01:20:00','Transfer','MovementCompleted','T-2');
 const result=await services.svcOperatorProductivity(root,'2026-10-15','2026-10-15','P07915');
 const counts=Object.fromEntries(result.hourlyCounts.map(row=>[row.movement_type,row.hours.reduce((sum,count)=>sum+count,0)]));
 assert.equal(counts.Replenishment,3);
 assert.equal(counts.Transfer,2);
 assert.equal(result.hourlyCounts.find(row=>row.movement_type==='Replenishment').hours[0],1);
 assert.equal(result.hourlyCounts.find(row=>row.movement_type==='Replenishment').hours[5],1);
 assert.equal(result.hourlyCounts.find(row=>row.movement_type==='Replenishment').hours[2],0);
});
test('operator productivity counts day-shift endings outside shift hours without changing duration rules',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','P09120',{id:'P09120',employee_number:'P09120',employee_name:'Day Operator',shift:'Day',shift_time:'09:30-17:30'});
 const add=async(id,time,action,movement)=>store.setDoc('productivity',id,{id,activity_time:`16/10/2026 ${time}`,employee_number:'P09120',employee_name:'Day Operator',movement_id:movement,movement_type:'Replenishment',action});
 await add('before-shift-start','08:00:00','MovementStarted','REP-BEFORE');
 await add('before-shift-end','08:05:00','MovementCompleted','REP-BEFORE');
 await add('in-shift-start','10:00:00','MovementStarted','REP-IN');
 await add('in-shift-end','10:01:00','MovementCompleted','REP-IN');
 const result=await services.svcOperatorProductivity(root,'2026-10-16','2026-10-16','P09120');
 const replenishment=result.hourlyCounts.find(row=>row.movement_type==='Replenishment');
 assert.equal(replenishment.hours.reduce((sum,count)=>sum+count,0),2);
 assert.equal(replenishment.hours[8],1);
 assert.equal(result.movementDurations.find(row=>row.movement_type==='Replenishment').count,2);
 assert.equal(result.movementDurations.find(row=>row.movement_type==='Replenishment').average_seconds,60);
 assert.equal(result.movementDurationDetails.length,1);
});
test('operator productivity excludes abandoned movements from counts and uses SHU completion as the next gap boundary',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('productivity','abandoned-start',{id:'abandoned-start',activity_time:'10/10/2026 08:00:00',employee_number:'P009',employee_name:'Operator One',movement_id:'PUT-1',movement_type:'Put Away',action:'MovementStarted'});
 await store.setDoc('productivity','abandoned-end',{id:'abandoned-end',activity_time:'10/10/2026 08:01:00',employee_number:'P009',employee_name:'Operator One',movement_id:'PUT-1',movement_type:'Put Away',action:'MovementAbandoned'});
 await store.setDoc('productivity','shu-end',{id:'shu-end',activity_time:'10/10/2026 08:02:00',employee_number:'P009',employee_name:'Operator One',movement_id:'SHU-1',movement_type:'SHU Consolidation',action:'MovementCompleted'});
 const result=await services.svcOperatorProductivity(root,'2026-10-10','2026-10-10','P009');
 const hourlyTotal=result.hourlyCounts.reduce((total,row)=>total+row.hours.reduce((sum,count)=>sum+count,0),0);
 assert.equal(hourlyTotal,1);
 assert.equal(result.movementDurations.length,1);
 assert.equal(result.movementDurations[0].movement_type,'SHU Consolidation');
 assert.equal(result.movementDurations[0].count,1);
 assert.equal(result.movementDurations[0].average_seconds,null);
 assert.equal(result.betweenMovementDetails.length,1);
 assert.deepEqual(
  (({completed_at,next_at,next_action,next_movement_type,gap_seconds})=>({completed_at,next_at,next_action,next_movement_type,gap_seconds}))(result.betweenMovementDetails[0]),
  {completed_at:'10/10/2026 08:01:00',next_at:'10/10/2026 08:02:00',next_action:'MovementCompleted',next_movement_type:'SHU Consolidation',gap_seconds:60}
 );
});
test('productivity dashboard ranks employees by long-gap count rather than share',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
  const add=async(id,employee,name,time,movement,action)=>store.setDoc('productivity',id,{id,activity_time:'10/10/2026 '+time,activity_date:'2026-10-10',employee_number:employee,employee_name:name,movement_id:movement,movement_type:'Put Away',action});
 const movements=async(employee,name,times)=>{for(let i=0;i<times.length;i++){const [start,end]=times[i],id=employee+'-'+i;await add(id+'-s',employee,name,start,id,'MovementStarted');await add(id+'-e',employee,name,end,id,'MovementCompleted');}};
 await movements('P009','Operator One',[
  ['08:00:00','08:01:00'],['08:10:00','08:11:00'],['08:20:00','08:21:00'],['08:30:00','08:31:00'],['08:32:00','08:33:00']
 ]);
 await movements('P010','Operator Two',[
  ['09:00:00','09:01:00'],['09:10:00','09:11:00'],['09:20:00','09:21:00']
 ]);
 const result=await services.svcProductivityDashboard(root,'2026-10-10','2026-10-10');
 assert.deepEqual(result.longGapEmployees.map(row=>[row.employee_number,row.longGaps,row.share]),[
  ['P009',3,75],['P010',2,100]
 ]);
});
test('operator productivity treats parked and cancelled events as boundaries without counting cancellations',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const add=async(id,time,movement,action,description='')=>store.setDoc('productivity',id,{id,activity_time:'10/10/2026 '+time,employee_number:'P009',employee_name:'Operator One',movement_id:movement,movement_type:'Replenishment',action,description});
 await add('park-start','08:00:00','REP-PARK','MovementStarted');
 await add('cancel-start','08:07:05','REP-CANCEL','MovementStarted');
 await add('park-end','08:07:05','REP-PARK','MovementParked');
 await add('cancel-end','08:09:12','REP-CANCEL','MovementCancelled');
 await add('valid-start','08:09:12','REP-VALID','MovementStarted');
 await add('valid-end','08:14:10','REP-VALID','MovementCompleted');
 const result=await services.svcOperatorProductivity(root,'2026-10-10','2026-10-10','P009');
  assert.equal(result.hourlyCounts.reduce((total,row)=>total+row.hours.reduce((sum,count)=>sum+count,0),0),1);
  assert.equal(result.movementDurations.reduce((total,row)=>total+row.count,0),1);
 assert.deepEqual(result.betweenMovementDetails.map(row=>row.gap_seconds),[0,0]);
 assert.deepEqual(result.betweenMovementDetails.map(row=>[row.completed_at,row.next_at]),[
  ['10/10/2026 08:07:05','10/10/2026 08:07:05'],
  ['10/10/2026 08:09:12','10/10/2026 08:09:12']
 ]);
});
test('operator productivity does not carry an overnight gap into the selected date',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const add=async(id,date,time,movement,action)=>store.setDoc('productivity',id,{id,activity_time:`${date} ${time}`,employee_number:'P009',employee_name:'Operator One',movement_id:movement,movement_type:'Put Away',action});
 await add('prior-start','09/10/2026','13:40:00','PUT-PRIOR','MovementStarted');
 await add('prior-end','09/10/2026','13:50:02','PUT-PRIOR','MovementCompleted');
 await add('selected-start','13/10/2026','06:10:11','PUT-FIRST','MovementStarted');
 await add('selected-end','13/10/2026','06:12:16','PUT-FIRST','MovementCompleted');
 await add('next-start','13/10/2026','06:13:19','PUT-NEXT','MovementStarted');
 await add('next-end','13/10/2026','06:14:47','PUT-NEXT','MovementCompleted');
 const result=await services.svcOperatorProductivity(root,'2026-10-13','2026-10-13','P009');
 assert.equal(result.betweenMovementDetails.length,1);
 assert.deepEqual(
  result.betweenMovementDetails.map(({completed_at,next_at,gap_seconds})=>({completed_at,next_at,gap_seconds})),
  [{completed_at:'13/10/2026 06:12:16',next_at:'13/10/2026 06:13:19',gap_seconds:63}]
 );
});
test('operator productivity uses calendar dates for movement counts and shift windows for overnight gaps',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await store.setDoc('employees','P009',{id:'P009',employee_number:'P009',employee_name:'Night Operator',shift:'Night',shift_time:'22:00-06:00'});
  const add=async(id,date,time,movement,action)=>store.setDoc('productivity',id,{id,activity_time:date+' '+time,activity_date:date.split('/').reverse().join('-'),employee_number:'P009',employee_name:'Night Operator',movement_id:movement,movement_type:'Put Away',action});
 await add('night-start','13/10/2026','22:10:00','NIGHT','MovementStarted');
 await add('night-end','13/10/2026','22:20:00','NIGHT','MovementCompleted');
 await add('morning-start','14/10/2026','05:20:00','MORNING','MovementStarted');
 await add('morning-end','14/10/2026','05:30:00','MORNING','MovementCompleted');
 await add('offshift-start','14/10/2026','12:00:00','OFFSHIFT','MovementStarted');
 await add('offshift-end','14/10/2026','12:10:00','OFFSHIFT','MovementCompleted');
 const result=await services.svcOperatorProductivity(root,'2026-10-13','2026-10-13','P009');
 assert.equal(result.hourlyCounts.length,1);
 assert.equal(result.hourlyCounts[0].hours[5],0);
 assert.equal(result.hourlyCounts[0].hours[12],0);
 assert.equal(result.hourlyCounts[0].hours[22],1);
 assert.equal(result.movementDurations[0].count,1);
 assert.deepEqual(result.betweenMovementDetails.map(row=>row.gap_seconds),[25200]);
  const dashboard=await services.svcProductivityDashboard(root,'2026-10-13','2026-10-13');
  assert.deepEqual(
   dashboard.idealTimeByOperator.map(({employee_number,over5Minutes,over10Minutes,highestGapSeconds})=>({
    employee_number,over5Minutes,over10Minutes,highestGapSeconds
   })),
   [{employee_number:'P009',over5Minutes:1,over10Minutes:1,highestGapSeconds:25200}]
  );
});
test('SHU duration intervals are attributed to the date of their starting completion',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const add=async(id,date,time,movement)=>store.setDoc('productivity',id,{id,activity_time:`${date} ${time}`,employee_number:'P07974',employee_name:'Anilkumar Vyas',movement_id:movement,movement_type:'SHU Consolidation',action:'MovementCompleted'});
 await add('shu-start','15/10/2026','11:35:58','4424454');
 await add('shu-end','16/10/2026','06:29:53','4424455');

 const startDate=await services.svcOperatorProductivity(root,'2026-10-15','2026-10-15','P07974');
 assert.equal(startDate.movementDurations.length,1);
 assert.equal(startDate.movementDurations[0].count,1);
 assert.equal(startDate.movementDurations[0].average_seconds,18*3600+53*60+55);
 assert.deepEqual(startDate.movementDurationDetails.map(({movement_id,start_at,end_at,duration_seconds})=>({movement_id,start_at,end_at,duration_seconds})),[
  {movement_id:'4424455',start_at:'15/10/2026 11:35:58',end_at:'16/10/2026 06:29:53',duration_seconds:18*3600+53*60+55}
 ]);

 const endDate=await services.svcOperatorProductivity(root,'2026-10-16','2026-10-16','P07974');
  assert.equal(endDate.movementDurations.length,1);
  assert.equal(endDate.movementDurations[0].count,1);
  assert.equal(endDate.movementDurations[0].average_seconds,null);
 assert.equal(endDate.movementDurationDetails.length,0);
 assert.equal(endDate.hourlyCounts[0].hours[6],1);
});
test('SHU movement count includes each completion while average uses completed intervals',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 const times=['08:00:00','08:05:24','08:10:48','08:16:12','08:21:36','08:27:00','08:32:24'];
 for(let index=0;index<times.length;index++){
  const id=`shu-${index}`;
  await store.setDoc('productivity',id,{id,activity_time:`10/10/2026 ${times[index]}`,employee_number:'P07974',employee_name:'Anilkumar Vyas',movement_id:String(4424454+index),movement_type:'SHU Consolidation',action:'MovementCompleted'});
 }
 const result=await services.svcOperatorProductivity(root,'2026-10-10','2026-10-10','P07974');
 assert.equal(result.movementDurations[0].count,7);
 assert.equal(result.movementDurations[0].average_seconds,324);
 assert.equal(result.movementDurationDetails.length,6);
});
test('attendance status locks and reviewed incident permissions are enforced',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Worker',telephone:'2',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3',reportingLine:'TL-1'});
 const worker=(await services.svcLogin('N-1','password3',false)).account,leader=(await services.svcLogin('TL-1','password2',false)).account;
 const status=await services.svcAddAttendanceStatus(leader,'ZZ','Special');await assert.rejects(services.svcAddAttendanceStatus(leader,'zz','Duplicate'),e=>e.code===409);
 await services.svcSaveAttendance(leader,[{employeeNumber:'N-1',date:'2026-10-08',time:'08:00',status:'ZZ'}]);
 await assert.rejects(services.svcUpdateAttendanceStatus(leader,status.id,'ZZZ','Special'),e=>e.appMessage==='A status code used in attendance cannot be changed. Update its description instead.');
 await assert.rejects(services.svcDeleteAttendanceStatus(leader,status.id),e=>e.appMessage==='A status used in attendance cannot be deleted.');
 await services.svcAddArea(root,'Dock');const id=await services.svcSaveIncident(worker,{title:'Near miss',type:'Near miss',severity:'Moderate',location:'Dock',occurredAt:'2026-10-05T10:00',description:'A near miss.'},[]);
 await services.svcReviewIncident(root,id,'Reviewed','Checked');await assert.rejects(services.svcUpdateIncident(worker,id,{title:'Edited',type:'Near miss',severity:'Moderate',location:'Dock',occurredAt:'2026-10-05T10:00',description:'Edited.'}),e=>e.code===403);
 await assert.rejects(services.svcDeleteIncident(worker,id),e=>e.code===403);await services.svcDeleteIncident(root,id);
});
test('date parser and analytical reports retain range, Bradford, and FTE semantics',async()=>{
 const store=new MemoryStore(),storage=new MemoryStorage();services.configureServices(store,storage,{iterations:1000});await seedStore(store);const root=(await services.svcRegister(adminForm)).account;
 await services.svcCreateEmployee(root,{employeeNumber:'TL-1',employeeName:'Lead One',telephone:'1',contactEmail:'lead@example.com',role:'TEAM_LEADER',password:'password2'});
 await services.svcCreateEmployee(root,{employeeNumber:'N-1',employeeName:'Worker',telephone:'2',contactEmail:'worker@example.com',role:'NORMAL_USER',password:'password3',startDate:'2000-01-01',reportingLine:'TL-1'});
 const worker=(await services.svcListEmployees(root)).find(x=>x.employeeNumber==='N-1'),tl='TL-1';
 const add=async(date,status)=>{const id=(await import('../src/util.js')).uuid();await store.setDoc('attendance',id,{id,employee_number:'N-1',employee_name:'Worker',finance:'',skill_task:'',team_leader_number:tl,attendance_date:date,attendance_time:'06:00',attendance_status:status,created_by:tl,created_at:new Date().toISOString()});};
 for(const [date,status] of [['2001-02-01','S'],['2001-02-02','RD'],['2001-02-03','P'],['2001-02-04','A'],['2001-02-05','RD'],['2001-02-06','S'],['2001-02-07','H'],['2001-02-08','S'],['2001-02-10','P']])await add(date,status);
 assert.equal(services.normalizeDateText('5-Mar-2026'),'2026-03-05');assert.equal(services.normalizeDateText('31/02/2026'),null);
 const extended=await services.svcExtendedAttendance(root,'2001-02-01','2001-02-09'),item=extended.employees.find(x=>x.employeeNumber==='N-1');
 assert.deepEqual({spells:item.bradford.spells,days:item.bradford.days,sick:item.bradford.sick,absent:item.bradford.absent,score:item.bradford.score},{spells:3,days:4,sick:3,absent:1,score:36});assert.equal(extended.daily.find(x=>x.date==='2001-02-03').present,1);
 const coverage=await services.svcAttendanceCoverage(root,'2001-02-01','2001-02-10');assert.equal(coverage.find(x=>x.leaderNumber==='TL-1').presentCount,1);
 for(const r of await store.list('attendance'))await store.deleteDoc('attendance',r.id);for(const [date,status] of [['2001-02-05','P'],['2001-02-06','P'],['2001-02-07','HD'],['2001-02-08','S'],['2001-02-10','P']])await add(date,status);const fte=await services.svcFteReport(root,'2001-02-05','2001-02-11'),lead=fte.leaders.find(x=>x.number==='TL-1');assert.equal(fte.weeks.length,1);assert.equal(lead.hours,15);assert.equal(lead.fte,0.4);
});


