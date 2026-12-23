import {DraftWriteQueue} from './draft-write-queue';
import type { DesignDocument } from '@design/document';
import type { DocumentStore, Draft, PendingSave } from './index';
import { newUUID } from './designer-commands';

export type SavePhase='clean'|'dirty'|'saving'|'offline'|'conflict'|'auth'|'error'|'local-error';
export interface SaveState {phase:SavePhase;localSaving:boolean;localFailed:boolean;version:number;message?:string}
interface Options {
  store:DocumentStore;draft:Draft;remoteVersion?:number;conflict?:boolean;
  persist(draft:Draft):Promise<void>;
  prepare(scene:DesignDocument):Promise<DesignDocument>;
  save(request:PendingSave,signal:AbortSignal):Promise<{version:number}>;
  rename(name:string,signal:AbortSignal):Promise<void>;
  onState(state:SaveState):void;
  automatic?:boolean;
  readOnly?:boolean;
}

/** One in-flight immutable request. The durable pending payload is also the retry payload. */
export class CloudSave {
  private sequence:number;private confirmed:number;private version:number;
  private title:string;private serverTitle:string;private pending?:PendingSave;
  private phase:SavePhase;private message?:string;private localFailed=false;
  private persistence=new DraftWriteQueue(draft=>this.options.persist(draft),()=>{
    this.localFailed=this.persistence.failed;
    if(this.localFailed){this.phase='local-error';this.message='本地保存失败，请导出备份';}
    this.emit();
  });
  private running?:Promise<void>;
  private timer?:ReturnType<typeof setTimeout>;private firstDirty=0;private retries=0;private disposed=false;
  private abort=new AbortController();private unsubscribe:()=>void;
  constructor(private options:Options){
    const d=options.draft;this.sequence=d.localSequence;this.confirmed=d.confirmedSequence??0;this.version=d.baseVersion;this.pending=d.pendingSave&&structuredClone(d.pendingSave);
    this.title=d.title||'未命名设计';this.serverTitle=d.serverTitle||this.title;
    this.phase=options.conflict&&!this.pending?'conflict':this.dirty?'dirty':'clean';
    this.unsubscribe=options.store.subscribe(()=>{this.sequence++;this.changed();});
  }
  get dirty(){return this.sequence>this.confirmed||!!this.pending||this.title!==this.serverTitle;}
  get blocked(){return ['conflict','auth','error','local-error','offline'].includes(this.phase);}
  get state():SaveState{return {phase:this.phase,localSaving:this.persistence.busy,localFailed:this.localFailed,version:this.version,message:this.message};}
  private emit(){if(!this.disposed)this.options.onState(this.state);}
  snapshot():Draft{return {scene:this.options.store.getSnapshot(),baseVersion:this.version,localSequence:this.sequence,confirmedSequence:this.confirmed,title:this.title,serverTitle:this.serverTitle,pendingSave:this.pending&&structuredClone(this.pending),savedAt:new Date().toISOString()};}
  async start(){await this.persist();this.emit();if(this.dirty&&!this.blocked)this.schedule();}
  rename(name:string){if(this.title===name)return;this.title=name;this.changed();}
  private changed(){
    if(!this.blocked&&this.phase!=='saving')this.phase='dirty';
    void this.persist().catch(()=>{});if(!this.blocked)this.schedule();this.emit();
  }
  private persist(){
    const writing=this.persistence.enqueue(()=>this.snapshot());
    this.emit();
    return writing;
  }
  async localSettled(){await this.persistence.settled();}
  private schedule(delay?:number){
    if(this.disposed||this.options.automatic===false)return;
    if(this.timer)clearTimeout(this.timer);if(!this.firstDirty)this.firstDirty=Date.now();
    this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},delay??Math.max(0,Math.min(1000,5000-(Date.now()-this.firstDirty))));
  }
  retry(){if(this.phase==='conflict'||this.disposed)return Promise.resolve();this.phase=this.dirty?'dirty':'clean';this.message=undefined;this.retries=0;return this.flush();}
  flush():Promise<void>{
    if(this.options.readOnly)return Promise.resolve();
    if(this.running)return this.running;if(this.disposed||this.blocked)return Promise.resolve();
    if(this.timer)clearTimeout(this.timer);this.timer=undefined;
    this.running=this.work().finally(()=>{this.running=undefined;});return this.running;
  }
  private async work(){
    try{
      await this.persist();
      while(this.dirty&&!this.disposed){
        this.phase='saving';this.emit();
        if(this.pending||this.sequence>this.confirmed){
          if(!this.pending){
            const sequence=this.sequence,scene=structuredClone(this.options.store.getSnapshot());
            const prepared=await this.options.prepare(scene);if(this.disposed)return;
            this.pending={scene:prepared,sequence,mutationId:newUUID(),baseVersion:this.version};
          }
          await this.persist();if(this.disposed)return;
          const pending=this.pending,result=await this.options.save(structuredClone(pending),this.abort.signal);if(this.disposed)return;
          if(result.version!==pending.baseVersion+1)throw new Error('云端返回了无效版本');
          this.version=result.version;this.confirmed=Math.max(this.confirmed,pending.sequence);this.pending=undefined;this.retries=0;
          await this.persist();
          if((this.options.remoteVersion||0)>result.version){this.phase='conflict';this.message='云端已有较新版本，请选择恢复方式';this.emit();return;}
        }
        if(this.title!==this.serverTitle){
          const name=this.title.trim();if(!name)throw new Error('请填写文件名称');
          await this.options.rename(name,this.abort.signal);if(this.disposed)return;this.serverTitle=name;if(this.title.trim()===name)this.title=name;await this.persist();
        }
      }
      if(!this.disposed){this.phase='clean';this.firstDirty=0;this.message=undefined;this.emit();}
    }catch(error){
      if(this.disposed)return;
      const e=error as {status?:number;code?:string;message?:string;retryAfterSeconds?:number};
      this.message=e.message||'云端保存失败，本地草稿已保留';
      if(this.localFailed)this.phase='local-error';
      else if(e.status===409&&e.code==='VERSION_CONFLICT')this.phase='conflict';
      else if(e.status===401)this.phase='auth';
      else if(e.status===undefined||e.status>=500||e.status===429){this.phase='offline';if(this.retries<3){const delay=Math.max([2000,5000,15000][this.retries++],(e.retryAfterSeconds||0)*1000);this.scheduleRetry(delay);}}
      else this.phase='error';
      this.emit();
    }
  }
  private scheduleRetry(delay:number){
    if(this.options.automatic===false||this.disposed)return;if(this.timer)clearTimeout(this.timer);
    this.timer=setTimeout(()=>{if(this.phase!=='offline'||this.disposed)return;this.phase='dirty';void this.flush();},delay);
  }
  async stop(){this.disposed=true;this.unsubscribe();this.abort.abort();if(this.timer)clearTimeout(this.timer);await this.persistence.settled().catch(()=>{});}
}
