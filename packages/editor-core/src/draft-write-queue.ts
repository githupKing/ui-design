import type {Draft} from './index';

/** One writer per local draft key. While IndexedDB is busy, only materialize
 * the newest snapshot when its turn arrives. All callers waiting for that
 * write share its success or failure. Network requests are never coalesced. */
export class DraftWriteQueue {
 private tail:Promise<void>=Promise.resolve();
 private next?:()=>Draft;
 private running=false;
 private error=false;
 constructor(private write:(draft:Draft)=>Promise<void>,private changed:()=>void=()=>{}){}
 get busy(){return this.running||!!this.next;}
 get failed(){return this.error;}
 enqueue(snapshot:()=>Draft){
  const queued=!!this.next;
  this.next=snapshot;
  if(queued)return this.tail;
  this.tail=this.tail.catch(()=>{}).then(async()=>{
   const read=this.next!;
   this.next=undefined;this.running=true;
   try{
    await this.write(read());this.error=false;
   }catch{
    this.error=true;
    throw new Error('本地保存失败，请导出备份');
   }finally{
    this.running=false;this.changed();
   }
  });
  return this.tail;
 }
 /** Include edits made while a leave guard was awaiting the previous write. */
 async settled(){
  for(;;){
   const tail=this.tail;
   try{await tail;}catch(e){if(this.tail===tail)throw e;}
   if(this.tail===tail)return;
  }
 }
}
