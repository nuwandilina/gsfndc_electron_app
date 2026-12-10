import {uuid,nowIso} from '../util.js';
export const DB_EMPLOYEE_COLUMNS=[
 ['is_active','BOOLEAN'],['inactive_reason','TEXT'],
 ['start_date','VARCHAR(10)'],['shift','VARCHAR(60)'],['shift_time','VARCHAR(60)'],['employment_type','VARCHAR(10)'],['finance','VARCHAR(100)'],['skill_task','VARCHAR(100)'],['reporting_line','VARCHAR(80)'],['reporting_manager','VARCHAR(80)'],['holiday_entitled','DOUBLE'],['holiday_taken','DOUBLE'],['holiday_left','DOUBLE'],['sick_days','DOUBLE'],['awol_days','DOUBLE'],['authorised_days','DOUBLE']
];
const employeeBase=['username','employee_number','employee_name','telephone','contact_email','user_role','password_salt','password_hash','password_iterations','created_at'];
export const DB_SCHEMA=[
 {table:'new_planning_model',documentId:'id',columns:['id','planning_date','inputs_json','results_json','initial_requested_json','remaining_json','saved_stages_json','version','updated_by','updated_at'],unique:[['planning_date']]},
 {table:'employees',documentId:'username',columns:[...employeeBase,...DB_EMPLOYEE_COLUMNS.map(x=>x[0])],unique:[['employee_number']]},
 {table:'employment_types',documentId:'id',columns:['id','type_name','normalized_name','created_at'],unique:[['normalized_name']],seed:['Core','Agency']},
 {table:'finance_codes',documentId:'id',columns:['id','finance_name','normalized_name','created_at'],unique:[['normalized_name']]},
  {table:'planning_model_metrics',documentId:'id',columns:['id','metric_name','normalized_name','display_order','created_at'],unique:[['normalized_name']]},
  {table:'planning_model_values',documentId:'id',columns:['id','scope_key','metric_id','planned_scheduled','actual_value','target_value','updated_by','updated_at'],unique:[['scope_key','metric_id']]},
 {table:'skill_tasks',documentId:'id',columns:['id','skill_name','normalized_name','created_at'],unique:[['normalized_name']]},
 {table:'shifts',documentId:'id',columns:['id','shift_name','normalized_name','shift_time','created_at'],unique:[['normalized_name']]},
 {table:'sessions',documentId:'token_hash',columns:['token_hash','username','expires_at']},
 {table:'warehouse_areas',documentId:'id',columns:['id','area_name','normalized_name','created_at'],unique:[['normalized_name']]},
 {table:'location_types',documentId:'id',columns:['id','location_type','normalized_name','created_at'],unique:[['normalized_name']]},
 {table:'locations',documentId:'id',columns:['id','location_code','location_type','area','normalized_location_code','created_at','created_by','updated_at','updated_by'],unique:[['normalized_location_code']]},
 {table:'operator_targets',documentId:'id',columns:['id','code','from_location_type','to_location_type','primary_target_per_hr_lpn','secondary_target_per_hr_lpn','normalized_code','created_at','updated_at']},
 {table:'productivity',documentId:'id',columns:['id','activity_time','activity_date','employee_number','employee_name','movement_id','movement_type','action','description','product_code','product','from_location','to_location','lpn','qty_to_move','qty_moved','dedupe_hash','uploaded_at','source_row']},
 {table:'productivity_import_keys',documentId:'id',columns:['id','created_at','complete']},
 {table:'import_batches',documentId:'id',columns:['id','import_type','payload_hash','result_json','created_at']},
 {table:'gr_activity',documentId:'id',columns:['id','activity_time','activity_date','activity_type','booking','product_code','product','bay','user_name','operator_name','booking_line_no','quantity_booked','quantity_received','lpn','uploaded_at','source_row']},
 {table:'incident_categories',documentId:'id',columns:['id','category_name','normalized_name','created_at'],unique:[['normalized_name']],seed:['Injury','Near miss','Equipment damage','Product damage','Spill or obstruction','Process disruption','Other']},
 {table:'incidents',documentId:'id',columns:['id','title','incident_type','incident_location','severity','occurred_at','incident_description','reporter_number','reporter_name','reporter_role','team_leader_number','team_leader_name','created_at','updated_at','review_status','review_comment','reviewed_by','reviewed_at']},
 {table:'attendance',documentId:'id',columns:['id','employee_number','employee_name','finance','skill_task','team_leader_number','attendance_date','attendance_time','attendance_status','created_by','created_at'],unique:[['employee_number','attendance_date']]},
 {table:'attendance_statuses',documentId:'id',columns:['id','status_code','description','normalized_code','created_at'],unique:[['normalized_code']],statusSeed:[['P','Present'],['RD','Rest Day'],['AA','Authorised Absence'],['H','Holiday'],['OT','Overtime']]},
 {table:'team_leader_budgets',documentId:'team_leader_number',columns:['team_leader_number','budget_headcount','revised_budget_headcount','updated_by','updated_at']},
 {table:'incident_images',documentId:'id',columns:['id','incident_id','file_name','mime_type','file_size','storage_path'],storageBlob:'incident_images/{incident_id}/{id}'}
];
export const COLLECTIONS=DB_SCHEMA.map(x=>x.table);
const OPERATOR_TARGET_SEEDS=[
 ['GI to WA Pickface','Goods In','Picking',8],
 ['GI to P1','Goods In','Put Away / Replen Staging',12],
 ['GI to WA Bulk','Goods In','Bulk',12],
 ['P1 Staging to WA Bulk','Put Away / Replen Staging','Bulk',12],
 ['WA Bulk to Pick','Bulk','Picking',8],
 ['WA Bulk to Staging','Bulk','Put Away / Replen Staging',14],
 ['Picktower to Pickface','Put Away / Replen Staging','Picking',10],
 ['CB to WA Bulk','Cage Build','Bulk',12],
 ['Cage build','Cage Build','Cage Build',10]
];
function locationTypeName(types,name){
 const normalized=String(name).toLowerCase().replace(/[^a-z0-9]/g,'');
 return types.find(type=>String(type.normalized_name||type.location_type).toLowerCase().replace(/[^a-z0-9]/g,'')===normalized)?.location_type||name;
}
export async function seedStore(store){
 const incidentCategories=DB_SCHEMA.find(x=>x.table==='incident_categories');
 if(!(await store.list(incidentCategories.table)).length)for(const value of incidentCategories.seed){const id=uuid();await store.setDoc(incidentCategories.table,id,{id,category_name:value,normalized_name:value.toLowerCase(),created_at:nowIso()});}
 const types=DB_SCHEMA.find(x=>x.table==='employment_types');
 if(!(await store.list(types.table)).length)for(const value of types.seed){const id=uuid();await store.setDoc(types.table,id,{id,type_name:value,normalized_name:value.toLowerCase(),created_at:nowIso()});}
 const statuses=DB_SCHEMA.find(x=>x.table==='attendance_statuses');
 if(!(await store.list(statuses.table)).length)for(const [status_code,description] of statuses.statusSeed){const id=uuid();await store.setDoc(statuses.table,id,{id,status_code,description,normalized_code:status_code.toLowerCase(),created_at:nowIso()});}
 const targetSchema=DB_SCHEMA.find(x=>x.table==='operator_targets');
 if(!(await store.list(targetSchema.table)).length){
  const masterTypes=await store.list('location_types');
  for(const [index,[code,from,to,primary]] of OPERATOR_TARGET_SEEDS.entries()){
   const id=`seed-${index+1}`,normalized_code=code.trim().toLowerCase();
   await store.setDoc(targetSchema.table,id,{id,code,from_location_type:locationTypeName(masterTypes,from),to_location_type:locationTypeName(masterTypes,to),primary_target_per_hr_lpn:primary,secondary_target_per_hr_lpn:null,normalized_code,created_at:nowIso(),updated_at:null});
  }
 }
}
