import {DraftWriteQueue} from './draft-write-queue';
import {applyChanges,assertDocument,diffScene,type DesignDocument,type SceneChange} from '@design/document';
import type {DocumentStore,Draft,PendingOperation} from './index';
import {mergePlan,type Choice} from './conflict-plan';
import type {SaveState} from './cloud-save';
import {newUUID} from './designer-commands';
export type OperationResult = {version:number;committedVersion:number;scene:DesignDocument;delta?:false}
 | {version:number;committedVersion:number;delta:true;baseVersion:number;changes:SceneChange[]};
interface Options {
 store:DocumentStore;draft:Draft;automatic?:boolean;readOnly?:boolean;
 persist(draft:Draft):Promise<void>;prepare(scene:DesignDocument):Promise<DesignDocument>;
 save(request:PendingOperation,signal:AbortSignal,preferDelta?:boolean):Promise<OperationResult>;
 rename(name:string,signal:AbortSignal):Promise<void>;onState(state:SaveState):void;onName?(name:string):void;
}
/** Durable operations, conditional field merge, and rebased local undo history. */
export class CollaborativeSave {
 private version:number;private base:DesignDocument;private sequence:number;private confirmed:number;
 private title:string;private serverTitle:string;private pending?:PendingOperation;
 private phase:SaveState['phase']='clean';private message?:string;private localFailed=false;
 private suppressed=false;private disposed=false;private timer?:ReturnType<typeof setTimeout>;private retries=0;
 private persistence=new DraftWriteQueue(draft=>this.options.persist(draft),()=>{
    this.localFailed=this.persistence.failed;
    if(this.localFailed){this.phase='local-error';this.message='本地保存失败，请导出备份';}
    this.emit();
  });
  private running?:Promise<void>;private abort=new AbortController();private unsubscribe:()=>void;
 private committedBase?:DesignDocument;
 private remote?:{scene:DesignDocument;version:number;name:string};
 constructor(private options:Options){
  const d=options.draft;this.version=d.baseVersion;this.base=structuredClone(d.collaboration?.baseScene||d.scene);this.sequence=d.localSequence;this.confirmed=d.confirmedSequence??0;this.pending=d.collaboration?.pending&&structuredClone(d.collaboration.pending);
  this.title=d.title||'未命名设计';this.serverTitle=d.serverTitle||this.title;this.phase=this.dirty?'dirty':'clean';
  this.unsubscribe=options.store.subscribe(()=>{if(this.suppressed||this.disposed)return;this.sequence++;if(!this.blocked)this.phase='dirty';void this.persist().catch(()=>{});if(!this.blocked)this.schedule();this.emit();});
 }
 get dirty(){return this.sequence>this.confirmed||!!this.pending||this.title!==this.serverTitle;}
 get blocked(){return ['conflict','auth','error','local-error','offline'].includes(this.phase);}
 get state():SaveState{return {phase:this.phase,localSaving:this.persistence.busy,localFailed:this.localFailed,version:this.version,message:this.message};}
 private emit(){if(!this.disposed)this.options.onState(this.state);}
 snapshot():Draft{return {scene:this.options.store.getSnapshot(),baseVersion:this.version,localSequence:this.sequence,confirmedSequence:this.confirmed,title:this.title,serverTitle:this.serverTitle,savedAt:new Date().toISOString(),collaboration:{baseScene:this.base,pending:this.pending&&structuredClone(this.pending)}};}
 private persist(){
    const writing=this.persistence.enqueue(()=>this.snapshot());
    this.emit();
    return writing;
  }
  async start(){await this.persist();if(this.dirty)this.schedule();this.emit();}
  async localSettled(){await this.persistence.settled();}
 rename(name:string){if(name===this.title)return;this.title=name;if(!this.blocked)this.phase='dirty';void this.persist().catch(()=>{});if(!this.blocked)this.schedule();this.emit();}
 private schedule(delay=400){if(this.disposed||this.options.automatic===false)return;if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},delay);}
 private publish(next:DesignDocument){this.suppressed=true;try{this.options.store.rebaseSnapshot(next);}finally{this.suppressed=false;}}
 receiveRemote(scene:DesignDocument,version:number,name:string){
  if(this.disposed||this.phase==='conflict'||version<this.version)return;
  assertDocument(scene);
  if(this.running||this.pending){if(!this.remote||version>=this.remote.version)this.remote={scene,version,name};return;}
  if(this.title===this.serverTitle){this.title=name;this.options.onName?.(name);}this.serverTitle=name;
  if(version===this.version)return;
  try{const local=diffScene(this.base,this.options.store.getSnapshot()),merged=applyChanges(scene,local);assertDocument(merged);this.publish(merged);this.base=structuredClone(scene);this.version=version;void this.persist().catch(()=>{});this.emit();}
  catch{this.phase='conflict';this.message='同一内容被其他成员修改，本地修改已保留，请逐项确认冲突';this.emit();}
 }
 /** Apply only to the exact confirmed base; callers request a full snapshot on failure. */
 receiveRemoteDelta(changes:SceneChange[],baseVersion:number,version:number,name:string):boolean{
  if(this.disposed||version<=this.version)return true;
  if(baseVersion!==this.version||!Number.isSafeInteger(version)||!Array.isArray(changes)||changes.length>512)return false;
  try{const scene=applyChanges(this.base,changes);assertDocument(scene);this.receiveRemote(scene,version,name);return true;}
  catch{return false;}
 }
 failAccess(message:string){this.phase='error';this.message=message;this.emit();}
 retry(){if(this.phase==='conflict'||this.disposed)return Promise.resolve();this.phase=this.dirty?'dirty':'clean';this.message=undefined;this.retries=0;return this.flush();}
 flush():Promise<void>{if(this.options.readOnly)return Promise.resolve();if(this.running)return this.running;if(this.disposed||this.blocked)return Promise.resolve();if(this.timer)clearTimeout(this.timer);this.timer=undefined;
  this.running=this.work().finally(()=>{this.running=undefined;if(this.remote&&!this.pending&&!this.blocked){const r=this.remote;this.remote=undefined;this.receiveRemote(r.scene,r.version,r.name);}});return this.running;
 }
 private async work(){
  try{
   await this.persist();
   while(this.dirty&&!this.disposed){
    this.phase='saving';this.emit();
    if(this.pending||this.sequence>this.confirmed){
     if(!this.pending){const sequence=this.sequence,localScene=this.options.store.getSnapshot(),prepared=await this.options.prepare(structuredClone(localScene));if(this.disposed)return;this.pending={scene:prepared,localScene,baseVersion:this.version,mutationId:newUUID(),sequence,changes:diffScene(this.base,prepared)};}
     await this.persist();if(this.disposed)return;
     const pending=this.pending;let result=await this.options.save(structuredClone(pending),this.abort.signal,true);if(this.disposed)return;
     if(result.delta){
      try{
       if(result.baseVersion!==pending.baseVersion||result.baseVersion!==this.version||!Array.isArray(result.changes)||result.changes.length>512)throw new Error('增量基线不匹配');
       const scene=applyChanges(this.base,result.changes);assertDocument(scene);result={version:result.version,committedVersion:result.committedVersion,scene};
      }catch{
       // Replaying the same mutation only retrieves its confirmed result.
       result=await this.options.save(structuredClone(pending),this.abort.signal,false);if(this.disposed)return;
       if(result.delta)throw new Error('无法获取完整的云端保存结果');
      }
     }
     assertDocument(result.scene);if(result.committedVersion<=pending.baseVersion||result.version<result.committedVersion)throw new Error('云端返回了无效版本');
     const localNew=diffScene(pending.localScene||pending.scene,this.options.store.getSnapshot());
     let merged:DesignDocument;try{merged=applyChanges(result.scene,localNew);assertDocument(merged);}catch{this.committedBase=pending.localScene||pending.scene;this.phase='conflict';this.message='保存期间同一内容发生并发修改，本地修改已保留';this.emit();return;}
     // History stores image references too; upload aliases must not invalidate an image's undo step.
     const aliases:Record<string,string>={};for(const [id,n] of Object.entries(pending.localScene?.nodes||{})){const remote=pending.scene.nodes[id];if(n.assetId&&remote?.assetId&&n.assetId!==remote.assetId)aliases[n.assetId]=remote.assetId;}
     this.suppressed=true;try{this.options.store.remapAssets(aliases);}finally{this.suppressed=false;}
     this.publish(merged);this.base=structuredClone(result.scene);this.version=result.version;this.confirmed=Math.max(this.confirmed,pending.sequence);this.pending=undefined;this.retries=0;await this.persist();
    }
    if(this.title!==this.serverTitle){const name=this.title.trim();if(!name)throw new Error('请填写文件名称');await this.options.rename(name,this.abort.signal);if(this.disposed)return;this.serverTitle=name;await this.persist();}
   }
   if(!this.disposed){this.phase='clean';this.message=undefined;this.emit();}
  }catch(error){if(this.disposed)return;const e=error as {status?:number;code?:string;message?:string;retryAfterSeconds?:number};this.message=e.message||'连接中断，本地操作已保留';
   if(this.localFailed)this.phase='local-error';else if(e.status===409&&e.code==='VERSION_CONFLICT')this.phase='conflict';else if(e.status===401)this.phase='auth';
   else if(e.status===undefined||e.status>=500||e.status===429){this.phase='offline';if(this.retries<3&&this.options.automatic!==false){const delay=Math.max([2000,5000,15000][this.retries++],(e.retryAfterSeconds||0)*1000);if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>{if(this.phase==='offline'&&!this.disposed){this.phase='dirty';void this.flush();}},delay);}}
   else {
    this.phase='error';
    // A validation rejection is definitive: no receipt was committed. Keep the
    // draft/base, but rebuild its delta with a new id on retry (including after
    // reload). Network failures must retain the original idempotent request.
    if(e.status===400&&e.code==='SCENE_INVALID'&&this.pending){this.pending=undefined;await this.persist().catch(()=>{});}
   }
   this.emit();
  }
 }
 compare(remote:{scene:DesignDocument;version:number;name:string}){
  if(this.phase!=='conflict'||this.disposed||remote.version<this.version)throw new Error('冲突状态已改变，请重新比较');
  assertDocument(remote.scene);
  const local=this.options.store.getSnapshot(),sequence=this.sequence;
  const plan=mergePlan(this.committedBase||this.base,local,remote.scene);
  return {rows:plan.rows,automatic:plan.automatic,version:remote.version,confirm:async(choices:ReadonlyMap<string,Choice>,latest:number)=>{
   if(this.running)await this.running;
   if(this.disposed||this.phase!=='conflict'||this.options.readOnly||latest!==remote.version||this.sequence!==sequence||this.options.store.getSnapshot()!==local)
    throw new Error('比较期间文件已变化，请重新比较');
   const next=plan.resolve(choices);
   this.publish(next);this.version=remote.version;this.base=structuredClone(remote.scene);
   if(this.title===this.serverTitle){this.title=remote.name;this.options.onName?.(remote.name);}
   this.serverTitle=remote.name;this.remote=undefined;this.pending=undefined;this.committedBase=undefined;
   this.confirmed=++this.sequence;
   if(diffScene(remote.scene,next).length)this.sequence++;
   this.retries=0;this.phase=this.dirty?'dirty':'clean';this.message=undefined;
   await this.persist();await this.flush();
  }};
 }
 async stop(){this.disposed=true;this.unsubscribe();this.abort.abort();if(this.timer)clearTimeout(this.timer);await this.persistence.settled().catch(()=>{});}
}
