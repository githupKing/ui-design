import { applyChanges, diffScene, assertDocument, type DesignDocument, type DesignNode, type SceneChange } from '@design/document';
type Listener = () => void;
export interface ReadonlyDocumentStore {
  getSnapshot(): DesignDocument;
  subscribe(listener: Listener): () => void;
}
export interface DocumentStoreOptions {
  /** Full Ajv validation is linear in layer count; editors validate on load and trust their own commands. */
  validateEdits?: boolean;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
export class DocumentStore implements ReadonlyDocumentStore {
  private current: DesignDocument;
  private listeners = new Set<Listener>();
  private past: DesignDocument[] = [];
  private future: DesignDocument[] = [];
  private sizes=new WeakMap<DesignDocument,number>();
  /** Character budget is a cheap stand-in for UTF-8 bytes; encoding megabytes on every edit is slower than the trim itself. */
  private sizeOf(doc:DesignDocument){let size=this.sizes.get(doc);if(size===undefined){const text=doc===this.current&&this.serialized?this.serialized:JSON.stringify(doc);size=text.length;this.sizes.set(doc,size);}return size;}
  // Charge the old node index and replaced values only when two adjacent,
  // immutable snapshots really share their unchanged nodes. Never retain a
  // predecessor by reference after trimming or branching from undo.
  private sharedCost=new WeakMap<DesignDocument,WeakMap<DesignDocument,number>>();
  private nodeCounts=new WeakMap<DesignDocument,number>();
  private trimHistory(next=this.current){
    let remaining=12*1024*1024,count=0;
    const trim=(items:DesignDocument[])=>{
      let start=items.length,neighbor=next;
      while(start>0&&count<200){
        const older=items[start-1];
        const size=this.sharedCost.get(older)?.get(neighbor)??this.sizeOf(older);
        if(size>remaining)break;
        remaining-=size;count++;start--;neighbor=older;
      }
      return items.slice(start);
    };
    this.past=trim(this.past);this.future=trim(this.future);
  }
  private validateEdits: boolean;
  private serialized?: string;
  constructor(initial: DesignDocument, options: DocumentStoreOptions = {}) { assertDocument(initial); this.current = freeze(structuredClone(initial)); this.validateEdits = options.validateEdits !== false; this.serialized = JSON.stringify(this.current); }
  /** Optional explicit check for tests/imports that bypass command preconditions. */
  validateNow() { assertDocument(this.current); }
  getSnapshot = () => this.current;
  subscribe = (listener: Listener) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(next: DesignDocument, serialized?: string) { this.current = freeze(next); this.serialized = serialized ?? JSON.stringify(next); this.listeners.forEach(listener => listener()); }
  execute(update: (draft: DesignDocument) => void) {
    const next = structuredClone(this.current); update(next); if (this.validateEdits) assertDocument(next);
    const serialized = JSON.stringify(next);
    if (serialized === (this.serialized ??= JSON.stringify(this.current))) return;
    this.past.push(this.current); this.future = [];
    this.trimHistory(next);
    this.publish(next, serialized);
  }
  /**
   * Existing-node patches cannot change keys or document metadata. Compute the
   * history budget from just the changed values, and defer full serialization
   * until a structural edit needs it. Metadata and the node index stay frozen.
   */
  patchExisting(ids: Iterable<string>, update: (draft: DesignDocument) => void) {
    const touched = [...new Set(ids)], old = this.current;
    const nodes = { ...old.nodes };
    for (const id of touched) {
      if (!old.nodes[id]) throw new Error('图层不存在');
      nodes[id] = structuredClone(old.nodes[id]);
    }
    const next: DesignDocument = Object.freeze({ ...old, schemaVersion: 3 as const, nodes: Object.freeze(nodes) });
    update(next);
    if (this.validateEdits) assertDocument(next);
    let changed = old.schemaVersion !== next.schemaVersion, delta = 0, replaced = 0;
    for (const id of touched) {
      const before = JSON.stringify(old.nodes[id]), after = JSON.stringify(nodes[id]);
      if (before !== after) changed = true;
      delta += after.length - before.length;
      replaced += Math.max(before.length,after.length);
      freeze(nodes[id]);
    }
    if (!changed) return;
    this.sizes.set(next, this.sizeOf(old) + delta);
    const entries=this.nodeCounts.get(old)??Object.keys(old.nodes).length;
    this.nodeCounts.set(next,entries);
    this.sharedCost.set(old,new WeakMap([[next,256+entries*48+replaced]]));
    this.past.push(old);
    this.future = [];
    this.trimHistory(next);
    this.current = next;
    this.serialized = undefined;
    this.listeners.forEach(listener => listener());
  }
  /**
   * Copy-on-write edit for commands that only touch the listed nodes and cannot
   * trigger document-wide normalization. Untouched nodes (already frozen) are shared.
   */
  executeTouched(ids: Iterable<string>, update: (draft: DesignDocument) => void) {
    const touched = [...new Set(ids)].filter(id => !!this.current.nodes[id]);
    const next: DesignDocument = {
      ...this.current,
      pages: this.current.pages.map(page => ({ ...page, children: [...page.children] })),
      nodes: { ...this.current.nodes },
      styles: { ...this.current.styles },
      ...(this.current.slices ? { slices: { ...this.current.slices } } : {}),
      ...(this.current.variables ? { variables: { ...this.current.variables } } : {}),
    };
    for (const id of touched) next.nodes[id] = structuredClone(this.current.nodes[id]);
    update(next);
    if (this.validateEdits) assertDocument(next);
    const serialized = JSON.stringify(next);
    if (serialized === (this.serialized ??= JSON.stringify(this.current))) return;
    this.past.push(this.current); this.future = [];
    this.trimHistory(next);
    for (const id of touched) freeze(next.nodes[id]);
    Object.freeze(next.nodes); Object.freeze(next.styles);
    for (const page of next.pages) { Object.freeze(page.children); Object.freeze(page); }
    Object.freeze(next.pages);
    if (next.variables) Object.freeze(next.variables);
    if (next.slices) Object.freeze(next.slices);
    Object.freeze(next);
    this.current = next; this.serialized = serialized;
    this.listeners.forEach(listener => listener());
  }
  replaceSnapshot(next:DesignDocument){assertDocument(next);this.past=[];this.future=[];this.publish(freeze(structuredClone(next)));}
  rebaseSnapshot(next:DesignDocument){
    assertDocument(next);
    let remaining=12*1024*1024;
    const rebase=(history:DesignDocument[])=>{const kept:DesignDocument[]=[];for(let i=history.length-1;i>=0;i--){try{const rebased=applyChanges(next,diffScene(this.current,history[i]));assertDocument(rebased);const size=this.sizeOf(rebased);if(size>remaining)break;remaining-=size;kept.push(freeze(rebased));}catch{/* A conflicting remote change invalidates this undo entry. */}}return kept.reverse();};
    this.past=rebase(this.past);this.future=rebase(this.future);this.trimHistory();this.publish(structuredClone(next));
  }
  remapAssets(aliases:Record<string,string>){
    if(!Object.keys(aliases).length)return;
    const replacements=new WeakMap<DesignNode,DesignNode>();
    const map=(scene:DesignDocument)=>{
      let nodes:DesignDocument['nodes']|undefined;
      for(const n of Object.values(scene.nodes)){
        if(!n.assetId||!Object.hasOwn(aliases,n.assetId)||!aliases[n.assetId])continue;
        const replacement=replacements.get(n)??Object.freeze({...n,assetId:aliases[n.assetId]});
        replacements.set(n,replacement);
        (nodes??={...scene.nodes})[n.id]=replacement;
      }
      return nodes?Object.freeze({...scene,nodes:Object.freeze(nodes)}):scene;
    };
    const old=[...this.past,this.current,...this.future.slice().reverse()];
    const mapped=old.map(map);
    for(let i=1;i<old.length;i++){
      const cost=this.sharedCost.get(old[i-1])?.get(old[i]);
      if(cost!==undefined)this.sharedCost.set(mapped[i-1],new WeakMap([[mapped[i],cost]]));
    }
    const center=this.past.length;
    this.past=mapped.slice(0,center);this.future=mapped.slice(center+1).reverse();
    this.restore(mapped[center]);
  }
  updateGeometry(id: string, geometry: Partial<Pick<DesignNode, 'x' | 'y' | 'width' | 'height' | 'rotation'>>) {
    if (!this.current.nodes[id] || this.current.nodes[id].locked) return;
    this.execute(doc => Object.assign(doc.nodes[id], geometry));
  }
  /** History already holds frozen snapshots. Do not traverse and serialize the
   * entire project on every undo or redo. Structural commands serialize lazily. */
  private restore(next:DesignDocument){
    this.current=next;this.serialized=undefined;
    this.listeners.forEach(listener=>listener());
  }
  undo() { const next = this.past.pop(); if (next) { this.future.push(this.current); this.restore(next); } }
  redo() { const next = this.future.pop(); if (next) { this.past.push(this.current); this.restore(next); } }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  asReadonly(): ReadonlyDocumentStore { return { getSnapshot: this.getSnapshot, subscribe: this.subscribe }; }
}
export interface PendingSave {scene:DesignDocument;baseVersion:number;mutationId:string;sequence:number}
export interface PendingOperation {scene:DesignDocument;localScene?:DesignDocument;baseVersion:number;mutationId:string;sequence:number;changes:SceneChange[]}
export interface Draft { scene: DesignDocument; baseVersion: number; localSequence: number; savedAt: string; title?: string; trashedAt?:string; confirmedSequence?:number;serverTitle?:string;pendingSave?:PendingSave;collaboration?:{baseScene:DesignDocument;pending?:PendingOperation} }
export interface DraftSummary {key:string;fileId:string;title:string;savedAt:string;trashedAt?:string;kind:'local'|'recovery';pages:number;layers:number}
export function isLocalDraftId(id:string){return /^(local|demo|draft_[a-f\d-]{36}|recovery_[a-f\d-]{36}_[a-f\d-]{36})$/i.test(id);}
export function isDirtyDraft(d:Draft){return !!d.collaboration?.pending||!!d.pendingSave||d.localSequence>(d.confirmedSequence??0)||!!d.serverTitle&&d.serverTitle!==d.title;}
export interface RecoverableDraft {key:string;draft:Draft}
export class DraftRepository {
  private db: Promise<IDBDatabase>;
  constructor() {
    this.db = new Promise((resolve, reject) => {
      let blocked=false;const req = indexedDB.open('design-workbench-drafts', 3);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('drafts')) req.result.createObjectStore('drafts');
        if (!req.result.objectStoreNames.contains('draftTrash')) req.result.createObjectStore('draftTrash');
        if (!req.result.objectStoreNames.contains('assets')) req.result.createObjectStore('assets');
      };
      req.onblocked=()=>{blocked=true;reject(new Error('请关闭其他旧版设计标签页，再重新打开草稿箱完成存储升级'));};
      req.onsuccess = () => {if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
      req.onerror = () => reject(req.error);
    });
  }
  private key(userId: string, fileId: string) { return JSON.stringify([userId, fileId]); }
  async read(userId: string, fileId: string): Promise<Draft | undefined> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const request = db.transaction('drafts', 'readonly').objectStore('drafts').get(this.key(userId, fileId));
      request.onsuccess = () => { try { const data = request.result as Draft | undefined; if (data) assertDocument(data.scene); resolve(data); } catch (error) { reject(error); } };
      request.onerror = () => reject(request.error);
    });
  }
  async write(userId: string, fileId: string, draft: Draft): Promise<void> {
    assertDocument(draft.scene); const db = await this.db;
    return new Promise((resolve, reject) => {
      const local=isLocalDraftId(fileId),transaction = db.transaction(local?['drafts','draftTrash']:['drafts'], 'readwrite');
      const store=transaction.objectStore('drafts'),key=this.key(userId,fileId);
      // A late autosave from another tab must not silently restore a trashed draft.
      if(local){const existing=transaction.objectStore('draftTrash').get(key);existing.onsuccess=()=>store.put({...draft,trashedAt:existing.result},key);}else store.put(draft,key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('Draft transaction aborted'));
    });
  }
  /** Metadata only; large scene validation is deferred until a draft is opened. */
  async list(userId:string):Promise<DraftSummary[]>{
    const db=await this.db,prefix=JSON.stringify([userId]).slice(0,-1)+',';
    return new Promise((resolve,reject)=>{
      const found:DraftSummary[]=[],tx=db.transaction('drafts','readonly');
      const req=tx.objectStore('drafts').openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'));
      req.onsuccess=()=>{const cursor=req.result;if(!cursor)return;
        try{const [owner,key]=JSON.parse(String(cursor.key));const d=cursor.value as Draft,local=isLocalDraftId(key),fileId=key.split('::')[0];
          if(owner===userId&&(local||/^[a-f\d-]{36}$/i.test(fileId)&&isDirtyDraft(d))&&d.scene?.pages&&d.scene.nodes)found.push({key,fileId,title:d.title||'未命名设计',savedAt:d.savedAt,trashedAt:d.trashedAt,kind:local?'local':'recovery',pages:d.scene.pages.length,layers:Object.keys(d.scene.nodes).length});
        }catch{/* Ignore invalid keys; preserve the original data for recovery. */}cursor.continue();};
      tx.oncomplete=()=>resolve(found.sort((a,b)=>b.savedAt.localeCompare(a.savedAt)));
      tx.onabort=tx.onerror=()=>reject(tx.error||new Error('无法读取本机草稿'));
    });
  }
  async trash(userId:string,fileId:string,trashed:boolean):Promise<void>{
    if(!isLocalDraftId(fileId))throw new Error('云端待恢复记录不能在这里移除');
    const db=await this.db;return new Promise((resolve,reject)=>{
      const tx=db.transaction(['drafts','draftTrash'],'readwrite'),store=tx.objectStore('drafts'),key=this.key(userId,fileId),req=store.get(key);
      req.onsuccess=()=>{if(!req.result){tx.abort();return;}const draft=req.result as Draft;if(trashed)draft.trashedAt=new Date().toISOString();else delete draft.trashedAt;if(trashed)tx.objectStore('draftTrash').put(draft.trashedAt,key);else tx.objectStore('draftTrash').delete(key);store.put(draft,key);};
      tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||new Error('草稿已不存在'));
    });
  }
  /** Find this account's other tab drafts without changing or replaying their queues. */
  async recoverable(userId:string,fileId:string,excludeKey:string):Promise<RecoverableDraft[]>{
    const db=await this.db,prefix=JSON.stringify([userId,fileId]).slice(0,-2);
    return new Promise((resolve,reject)=>{
      const found:RecoverableDraft[]=[],tx=db.transaction('drafts','readonly');
      const request=tx.objectStore('drafts').openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'));
      request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;
        const [owner,key]=JSON.parse(String(cursor.key));const draft=cursor.value as Draft;
        if(owner===userId&&key!==excludeKey&&(key===fileId||key.startsWith(fileId+'::'))&&isDirtyDraft(draft)){
          try{assertDocument(draft.scene);found.push({key,draft});}catch{/* A corrupt draft cannot be imported into a valid document. */}
        }
        cursor.continue();
      };
      tx.oncomplete=()=>resolve(found.sort((a,b)=>b.draft.savedAt.localeCompare(a.draft.savedAt)));
      tx.onabort=tx.onerror=()=>reject(tx.error||new Error('无法读取本机草稿'));
    });
  }
  async close() { (await this.db).close(); }
  private binaryAssets=false;
  async putAsset(scope: string, id: string, blob: Blob): Promise<void> {
    const db = await this.db;
    const write=(value:Blob|{imageBytes:ArrayBuffer;mime:string})=>new Promise<void>((resolve, reject) => {
      const tx = db.transaction('assets', 'readwrite');
      tx.objectStore('assets').put(value, JSON.stringify([scope, id]));
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('图片保存失败'));
    });
    // Some ephemeral WebKit stores accept binary data but abort Blob/File writes.
    // Keep the fast path elsewhere, and propagate quota, permission and I/O failures.
    if(!this.binaryAssets){
      try{await write(blob);return;}
      catch(e){
        const {name,message}=e as Error;
        if(name!=='DataCloneError'&&!(name==='UnknownError'&&/blob|file data/i.test(message)))throw e;
      }
    }
    await write({imageBytes:await blob.arrayBuffer(),mime:blob.type});
    this.binaryAssets=true;
  }
  async getAsset(scope: string, id: string): Promise<Blob | undefined> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const request = db.transaction('assets', 'readonly').objectStore('assets').get(JSON.stringify([scope, id]));
      request.onsuccess = () => {
        const value=request.result;
        resolve(value?.imageBytes instanceof ArrayBuffer&&typeof value.mime==='string'
          ?new Blob([value.imageBytes],{type:value.mime}):value);
      };
      request.onerror = () => reject(request.error);
    });
  }
  async linkAsset(scope:string,id:string,remoteId:string):Promise<void>{
    const db=await this.db;return new Promise((resolve,reject)=>{const tx=db.transaction('assets','readwrite');tx.objectStore('assets').put(remoteId,JSON.stringify([scope,id,'remote']));tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||new Error('图片关联保存失败'));});
  }
  async assetLink(scope:string,id:string):Promise<string|undefined>{
    const db=await this.db;return new Promise((resolve,reject)=>{const req=db.transaction('assets','readonly').objectStore('assets').get(JSON.stringify([scope,id,'remote']));req.onsuccess=()=>resolve(typeof req.result==='string'?req.result:undefined);req.onerror=()=>reject(req.error);});
  }
}
export class ResourceScope {
  private disposers = new Set<() => void>();
  private disposed = false;
  own(dispose: () => void) { if (this.disposed) dispose(); else this.disposers.add(dispose); return dispose; }
  request() { const controller = new AbortController(); this.own(() => controller.abort()); return controller.signal; }
  dispose() { this.disposed = true; for (const dispose of this.disposers) dispose(); this.disposers.clear(); }
}

export * from './designer-commands';
export * from './drag-editing';
export * from './geometry';
export * from './selection';
export {planLayoutDrag,layoutDragPreview,type LayoutDropPlan} from './layout-editing';
export * from './sample';
export * from './cloud-save';

export * from './components';
export * from './collaborative-save';

export * from './comment-anchor';

export * from './vector-editing';
export * from './scene-features';
