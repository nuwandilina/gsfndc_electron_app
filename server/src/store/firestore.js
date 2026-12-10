const ids={employees:'username',sessions:'token_hash',team_leader_budgets:'team_leader_number'};
const matches=(row,filters)=>filters.every(([field,op,value])=>op==='=='?row[field]===value:op==='!='?row[field]!==value:op==='<'?row[field]<value:op==='<='?row[field]<=value:op==='>'?row[field]>value:op==='>='?row[field]>=value:false);
export const documentId=(collection,row)=>row[ids[collection]||'id'];
export class FirestoreStore {
 constructor(db){this.db=db;}
 async getDoc(c,id){const s=await this.db.collection(c).doc(String(id)).get();return s.exists?s.data():null;}
 async setDoc(c,id,data){await this.db.collection(c).doc(String(id)).set(data);}
 async updateDoc(c,id,patch){await this.db.collection(c).doc(String(id)).update(patch);return this.getDoc(c,id);}
 async deleteDoc(c,id){await this.db.collection(c).doc(String(id)).delete();}
 async list(c,filters=[]){let q=this.db.collection(c);if(filters.length){const [field,op,value]=filters[0];q=q.where(field,op,value);}const s=await q.get();return s.docs.map(d=>d.data()).filter(r=>matches(r,filters));}
 async *scan(c,filters=[],fields){
  let q=this.db.collection(c);
  if(filters.length){const [field,op,value]=filters[0];q=q.where(field,op,value);}
  for await(const snapshot of q.stream()){
   const row=snapshot.data();
   if(!matches(row,filters))continue;
   yield fields?Object.fromEntries(fields.map(field=>[field,row[field]])):row;
  }
 }
 async batch(work){const batch=new FirestoreBatch(this.db),result=await work(batch);await batch.commit();return result;}
 async transaction(work){return this.db.runTransaction(tx=>work(new FirestoreTransaction(this.db,tx)));}
}
class FirestoreTransaction {
 constructor(db,tx){this.db=db;this.tx=tx;}
 async getDoc(c,id){const s=await this.tx.get(this.db.collection(c).doc(String(id)));return s.exists?s.data():null;}
 async setDoc(c,id,data){this.tx.set(this.db.collection(c).doc(String(id)),data);}
 async updateDoc(c,id,patch){this.tx.update(this.db.collection(c).doc(String(id)),patch);}
 async deleteDoc(c,id){this.tx.delete(this.db.collection(c).doc(String(id)));}
 async list(c,filters=[]){let q=this.db.collection(c);if(filters.length){const [field,op,value]=filters[0];q=q.where(field,op,value);}const s=await this.tx.get(q);return s.docs.map(d=>d.data()).filter(r=>matches(r,filters));}
}
class FirestoreBatch {
 constructor(db){this.db=db;this.batch=db.batch();}
 async getDoc(c,id){const s=await this.db.collection(c).doc(String(id)).get();return s.exists?s.data():null;}
 async setDoc(c,id,data){this.batch.set(this.db.collection(c).doc(String(id)),data);}
 async updateDoc(c,id,patch){this.batch.update(this.db.collection(c).doc(String(id)),patch);}
 async deleteDoc(c,id){this.batch.delete(this.db.collection(c).doc(String(id)));}
 async list(c,filters=[]){let q=this.db.collection(c);if(filters.length){const [field,op,value]=filters[0];q=q.where(field,op,value);}const s=await q.get();return s.docs.map(d=>d.data()).filter(r=>matches(r,filters));}
 async batch(work){return work(this);}
 async commit(){await this.batch.commit();}
}
