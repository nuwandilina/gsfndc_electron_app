const ids={employees:'username',sessions:'token_hash',team_leader_budgets:'team_leader_number'};
export const documentId=(collection,row)=>row[ids[collection]||'id'];
export class MemoryStore {
 constructor(seed={}){this.data=new Map();this.loginFailureCounters=new Map();for(const [c,rows] of Object.entries(seed))this.data.set(c,new Map(rows.map(r=>[String(documentId(c,r)),structuredClone(r)])));}
 async isLoginFailureBlocked(key,now,maxFailures){const entry=this.loginFailureCounters.get(key);if(!entry)return false;if(entry.expiresAt<=now){this.loginFailureCounters.delete(key);return false;}return entry.count>=maxFailures;}
 async recordLoginFailure(key,now,expiresAt){const entry=this.loginFailureCounters.get(key);if(entry&&entry.expiresAt>now){entry.count++;}else{this.loginFailureCounters.set(key,{count:1,expiresAt});}if(this.loginFailureCounters.size>5000){for(const [candidate,value] of this.loginFailureCounters){if(value.expiresAt<=now||this.loginFailureCounters.size>4000)this.loginFailureCounters.delete(candidate);if(this.loginFailureCounters.size<=4000)break;}}}
 async clearLoginFailure(key){this.loginFailureCounters.delete(key);}
 table(c){if(!this.data.has(c))this.data.set(c,new Map());return this.data.get(c);}
 async getDoc(c,id){const d=this.table(c).get(String(id));return d?structuredClone(d):null;}
 async setDoc(c,id,data){this.table(c).set(String(id),structuredClone(data));}
 async updateDoc(c,id,patch){const d=await this.getDoc(c,id);if(!d)return null;const n={...d,...structuredClone(patch)};this.table(c).set(String(id),n);return structuredClone(n);}
 async deleteDoc(c,id){this.table(c).delete(String(id));}
 async list(c,filters=[]){let a=[...this.table(c).values()];for(const [field,op,value] of filters)a=a.filter(r=>op==='=='?r[field]===value:op==='!='?r[field]!==value:op==='<'?r[field]<value:op==='<='?r[field]<=value:op==='>'?r[field]>value:op==='>='?r[field]>=value:false);return structuredClone(a);}
 async *scan(c,filters=[],fields){
  const matches=(row)=>filters.every(([field,op,value])=>op==='=='?row[field]===value:op==='!='?row[field]!==value:op==='<'?row[field]<value:op==='<='?row[field]<=value:op==='>'?row[field]>value:op==='>='?row[field]>=value:false);
  for(const row of this.table(c).values())if(matches(row)){
   const copy=structuredClone(row);
   yield fields?Object.fromEntries(fields.map(field=>[field,copy[field]])):copy;
  }
 }
 async insertManyIgnore(c,records){const inserted=[];for(const row of records){const id=String(documentId(c,row));if(this.table(c).has(id))continue;this.table(c).set(id,structuredClone(row));inserted.push(id);}return inserted;}
 async transaction(work){return this.batch(work);}
 async batch(work){const before=structuredClone([...this.data].map(([k,v])=>[k,[...v]]));try{return await work(this);}catch(e){this.data=new Map(before.map(([k,v])=>[k,new Map(v)]));throw e;}}
}


