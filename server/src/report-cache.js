// Bounded, process-local result caching. A dependency's deadline must not be
// extended when its result is included in another report.
export class ReportCache {
 constructor({ttlMs=60000,maxEntries=16}={}){
  this.ttlMs=ttlMs;
  this.maxEntries=maxEntries;
  this.entries=new Map();
 }
 remove(key,entry){
  if(this.entries.get(key)!==entry)return;
  clearTimeout(entry.timer);
  this.entries.delete(key);
 }
 clear(){
  for(const [key,entry] of this.entries)this.remove(key,entry);
 }
 get(key,load){
  const now=Date.now();
  for(const [candidate,entry] of this.entries){
   if(entry.expiresAt<=now)this.remove(candidate,entry);
  }
  const cached=this.entries.get(key);
  if(cached)return cached.promise;
  if(this.entries.size>=this.maxEntries){
   for(const [candidate,entry] of this.entries){
    if(entry.expiresAt!==Infinity){this.remove(candidate,entry);break;}
   }
  }
  // Don't retain an unbounded number of pending requests or large results.
  if(this.entries.size>=this.maxEntries)return Promise.resolve().then(load).then(result=>result.value);
  const entry={expiresAt:Infinity,promise:null,timer:null};
  entry.promise=Promise.resolve().then(load).then(result=>{
   if(this.entries.get(key)===entry){
    entry.expiresAt=Math.min(Date.now()+this.ttlMs,result.expiresAt??Infinity);
    if(entry.expiresAt<=Date.now())this.remove(key,entry);
    else entry.timer=setTimeout(()=>this.remove(key,entry),entry.expiresAt-Date.now()).unref();
   }
   return result.value;
  }).catch(error=>{
   this.remove(key,entry);
   throw error;
  });
  this.entries.set(key,entry);
  return entry.promise;
 }
}
