import { randomBytes as random, randomUUID, createHash, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
export const ROLE={NORMAL_USER:'NORMAL_USER',TEAM_LEADER:'TEAM_LEADER',MANAGER:'MANAGER',SUPER_ADMIN:'SUPER_ADMIN'};
export const ROLE_LABELS={NORMAL_USER:'Normal user',TEAM_LEADER:'Team Leader',MANAGER:'Manager',SUPER_ADMIN:'Super Admin'};
export const ROLE_ORDER=Object.values(ROLE);
export const INCIDENT_SEVERITIES=['Low','Moderate','High','Critical'];
export const MAX_IMAGES=5, MAX_IMAGE_SIZE=8*1024*1024;
export const MONTH_NAMES=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const DAY_NAMES=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export const EMPLOYEE_EXTRA_FIELDS=[
 {key:'startDate',column:'start_date',header:'Start Date',kind:'date'},{key:'shift',column:'shift',header:'Shift',kind:'shift'},
 {key:'shiftTime',column:'shift_time',header:'Shift Time',kind:'text',max:20},{key:'employmentType',column:'employment_type',header:'Core/Agency',kind:'type'},
 {key:'finance',column:'finance',header:'Finance',kind:'finance'},{key:'skillTask',column:'skill_task',header:'Skill/Task',kind:'skill'},
 {key:'reportingLine',column:'reporting_line',header:'Reporting Line',kind:'leader'},{key:'reportingManager',column:'reporting_manager',header:'Reporting Manager',kind:'manager'},
 {key:'holidayEntitled',column:'holiday_entitled',header:'Entitle Holiday',alias:'entitledholiday',kind:'number'},{key:'holidayTaken',column:'holiday_taken',header:'Holiday Taken',kind:'number'},
 {key:'holidayLeft',column:'holiday_left',header:'Holidays Left',kind:'number'},{key:'sick',column:'sick_days',header:'Sick',kind:'number'},
 {key:'awol',column:'awol_days',header:'AWOL',kind:'number'},{key:'authorised',column:'authorised_days',header:'Authorised',kind:'number'}];
export const trim=v=>String(v??'').replace(/^\s+|\s+$/g,'');
export const nz=v=>v==null?'':String(v);
export const pad=(n,w=2)=>String(n).padStart(w,'0');
export const nowIso=()=>new Date().toISOString();
export const uuid=()=>randomUUID();
export const toHex=b=>Buffer.from(b).toString('hex');
export const newSalt=()=>random(16).toString('hex');
export const sha256Hex=text=>createHash('sha256').update(text,'utf8').digest('hex');
export function passwordHash(password,saltHex,iterations=60000){return pbkdf2Sync(password,Buffer.from(saltHex,'hex'),Number(iterations),32,'sha256').toString('hex');}
export function safeEqual(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y);}
export function appError(message,code){const e=new Error(message);e.appMessage=message;e.code=code||400;return e;}
export function errorText(error,fallback){return error?.appMessage||fallback||'An unexpected error occurred.';}
export function parseLocalDateTime(text){const m=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(text||'');return m?new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5]):null;}
export function parseDate(value){if(!value)return null;const d=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)?parseLocalDateTime(value):new Date(value);return d&&!isNaN(d.getTime())?d:null;}
export function formatDateTime(v){const d=parseDate(v);return d?d.toLocaleString():'';}
export function formatDay(v){const d=parseDate(v);return d?d.toLocaleDateString():'—';}
export function localDateTimeValue(d=new Date()){return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;}
export function monthKey(d){return `${d.getFullYear()}-${pad(d.getMonth()+1)}`;}
export function esc(value){return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
export const indexOf=(list,value)=>list.indexOf(value);
export const fromHex=hex=>Buffer.from(hex,'hex');
