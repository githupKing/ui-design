import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChanges,assertDocument,diffScene,type DesignDocument} from '@design/document';
import {CollaborativeSave,DocumentStore,DesignerCommands,makeNode,type Draft,type OperationResult,type PendingOperation} from '../src';
function initial(){const n=makeNode('rect','page_main',{x:10,y:20});return {schemaVersion:2,pages:[{id:'page_main',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}} as DesignDocument;}
function server(scene:DesignDocument){let version=1;const receipts=new Map<string,number>();return {get scene(){return scene;},get version(){return version;},async save(p:PendingOperation):Promise<OperationResult>{const committed=receipts.get(p.mutationId);if(committed)return {scene,version,committedVersion:committed};try{scene=applyChanges(scene,p.changes);assertDocument(scene);}catch{throw Object.assign(new Error('conflict'),{status:409,code:'VERSION_CONFLICT'});}version++;receipts.set(p.mutationId,version);return {scene,version,committedVersion:version};}};}
function client(remote:ReturnType<typeof server>,draft?:Draft,custom?:(p:PendingOperation,signal:AbortSignal,preferDelta?:boolean)=>Promise<OperationResult>){const d=draft||{scene:remote.scene,baseVersion:remote.version,localSequence:0,confirmedSequence:0,savedAt:'',title:'test',serverTitle:'test'},store=new DocumentStore(d.scene);let persisted:Draft|undefined;const saver=new CollaborativeSave({store,draft:d,automatic:false,persist:async d=>{persisted=structuredClone(d);},prepare:async s=>s,save:custom||remote.save,rename:async()=>{},onState:()=>{}});return {store,saver,commands:new DesignerCommands(store),get persisted(){return persisted!;}};}
test('incremental remote nodes rebase local edits and undo without losing another author’s change',async()=>{
 const backend=server(initial()),a=client(backend),b=client(backend),id=Object.keys(backend.scene.nodes)[0],base=structuredClone(backend.scene);
 a.commands.patch([id],{x:80});b.commands.patch([id],{y:90});await b.saver.flush();
 const delta=[{path:['nodes',id],hadBefore:true,before:base.nodes[id],hasAfter:true,after:backend.scene.nodes[id]}];
 assert.equal(a.saver.receiveRemoteDelta(delta,1,2,'test'),true);assert.equal(a.store.getSnapshot().nodes[id].x,80);assert.equal(a.store.getSnapshot().nodes[id].y,90);
 await a.saver.flush();a.store.undo();await a.saver.flush();assert.equal(backend.scene.nodes[id].x,10);assert.equal(backend.scene.nodes[id].y,90);
 await a.saver.stop();await b.saver.stop();
});
test('incremental save result preserves concurrent remote fields and edits made while saving',async()=>{
 const backend=server(initial()),id=Object.keys(backend.scene.nodes)[0],bases=new Map([[1,structuredClone(backend.scene)]]);let release!:()=>void,calls=0;
 const gate=new Promise<void>(r=>release=r),a=client(backend,undefined,async p=>{
  if(++calls===1)await gate;
  const result=await backend.save(p);bases.set(result.version,structuredClone(backend.scene));
  return {version:result.version,committedVersion:result.committedVersion,delta:true,baseVersion:p.baseVersion,changes:diffScene(bases.get(p.baseVersion)!,backend.scene)};
 }),b=client(backend);
 a.commands.patch([id],{x:70});const saving=a.saver.flush();await new Promise(r=>setTimeout(r,0));
 b.commands.patch([id],{y:90});await b.saver.flush();a.commands.patch([id],{rotation:20});release();await saving;
 assert.equal(a.saver.state.phase,'clean');assert.equal(calls,2);assert.equal(a.store.getSnapshot().nodes[id].x,70);assert.equal(a.store.getSnapshot().nodes[id].y,90);assert.equal(a.store.getSnapshot().nodes[id].rotation,20);
 a.store.undo();await a.saver.flush();assert.equal(backend.scene.nodes[id].rotation,0);assert.equal(backend.scene.nodes[id].y,90);
 await a.saver.stop();await b.saver.stop();
});
test('invalid save delta replays the same mutation for a full result without a duplicate commit',async()=>{
 for(const malformed of ['base','scene']){
  const backend=server(initial()),id=Object.keys(backend.scene.nodes)[0],ids:string[]=[],preferences:boolean[]=[];
  const a=client(backend,undefined,async(p,_signal,prefer)=>{
   ids.push(p.mutationId);preferences.push(!!prefer);const result=await backend.save(p);
   return prefer?{version:result.version,committedVersion:result.committedVersion,delta:true,baseVersion:malformed==='base'?0:p.baseVersion,changes:[{path:['nodes',id],hadBefore:false,before:null,hasAfter:false,after:null}]}:result;
  });
  a.commands.patch([id],{x:55});await a.saver.flush();assert.equal(a.saver.state.phase,'clean');assert.equal(backend.version,2);assert.equal(a.store.getSnapshot().nodes[id].x,55);assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.deepEqual(preferences,[true,false]);await a.saver.stop();
 }
});
test('invalid or mismatched incremental bases leave the draft unchanged and request full sync',async()=>{
 const backend=server(initial()),a=client(backend),before=structuredClone(a.store.getSnapshot()),id=Object.keys(before.nodes)[0];
 assert.equal(a.saver.receiveRemoteDelta([],0,2,'test'),false);
 assert.equal(a.saver.receiveRemoteDelta([{path:['nodes',id],hadBefore:true,before:{wrong:true},hasAfter:false,after:null}],1,2,'test'),false);
 assert.equal(a.saver.receiveRemoteDelta([{path:['nodes',id],hadBefore:true,before:before.nodes[id],hasAfter:false,after:null}],1,2,'test'),false);
 assert.deepEqual(a.store.getSnapshot(),before);assert.equal(a.saver.state.version,1);
 const remote=structuredClone(before);remote.nodes[id].x=123;a.saver.receiveRemote(remote,2,'test');
 assert.equal(a.store.getSnapshot().nodes[id].x,123);assert.equal(a.saver.receiveRemoteDelta([],1,2,'test'),true);
 await a.saver.stop();
});
test('incremental updates received during an in-flight save are deferred and cannot roll back its result',async()=>{
 const backend=server(initial()),base=structuredClone(backend.scene),id=Object.keys(base.nodes)[0];let release!:()=>void;
 const gate=new Promise<void>(r=>release=r),a=client(backend,undefined,async p=>{await gate;return backend.save(p);}),b=client(backend);
 a.commands.patch([id],{x:77});const saving=a.saver.flush();await new Promise(r=>setTimeout(r,0));b.commands.patch([id],{y:88});await b.saver.flush();
 assert.equal(a.saver.receiveRemoteDelta([{path:['nodes',id],hadBefore:true,before:base.nodes[id],hasAfter:true,after:backend.scene.nodes[id]}],1,2,'test'),true);
 release();await saving;assert.equal(a.saver.state.version,3);assert.equal(a.store.getSnapshot().nodes[id].x,77);assert.equal(a.store.getSnapshot().nodes[id].y,88);
 await a.saver.stop();await b.saver.stop();
});
test('three clients merge distinct fields and undo retains another member’s geometry and paint',async()=>{const backend=server(initial()),a=client(backend),b=client(backend),c=client(backend),id=Object.keys(backend.scene.nodes)[0];a.commands.patch([id],{x:80});b.commands.patch([id],{y:90});c.commands.patch([id],{paint:{...c.store.getSnapshot().nodes[id].paint,fill:'#FF0000FF'}});await Promise.all([a.saver.flush(),b.saver.flush(),c.saver.flush()]);for(const peer of [a,b,c])peer.saver.receiveRemote(backend.scene,backend.version,'test');assert.equal(backend.scene.nodes[id].x,80);assert.equal(backend.scene.nodes[id].y,90);assert.equal(backend.scene.nodes[id].paint.fill,'#FF0000FF');a.store.undo();await a.saver.flush();assert.equal(backend.scene.nodes[id].x,10);assert.equal(backend.scene.nodes[id].y,90);assert.equal(backend.scene.nodes[id].paint.fill,'#FF0000FF');for(const peer of [a,b,c])await peer.saver.stop();});
test('concurrent new layers merge child insertion without dropping either node',async()=>{const backend=server(initial()),a=client(backend),b=client(backend),n1=makeNode('ellipse','page_main'),n2=makeNode('text','page_main');a.commands.add(n1);b.commands.add(n2);await a.saver.flush();await b.saver.flush();assert.equal(b.saver.state.phase,'clean');assert.equal(backend.scene.pages[0].children.length,3);assertDocument(backend.scene);await a.saver.stop();await b.saver.stop();});
test('overlapping edits keep the losing local draft and block further writes',async()=>{const backend=server(initial()),a=client(backend),b=client(backend),id=Object.keys(backend.scene.nodes)[0];a.commands.patch([id],{x:40});b.commands.patch([id],{x:70});await a.saver.flush();await b.saver.flush();assert.equal(b.saver.state.phase,'conflict');assert.equal(b.store.getSnapshot().nodes[id].x,70);assert.equal(backend.scene.nodes[id].x,40);await b.saver.retry();assert.equal(b.saver.state.phase,'conflict');await a.saver.stop();await b.saver.stop();});
test('a lost response replays the persisted operation after reload and receives later remote updates',async()=>{const backend=server(initial()),id=Object.keys(backend.scene.nodes)[0],a=client(backend,undefined,async p=>{await backend.save(p);throw new TypeError('offline');});a.commands.patch([id],{x:60});await a.saver.flush();assert.equal(a.saver.state.phase,'offline');const draft=a.persisted;assert.ok(draft.collaboration?.pending);await a.saver.stop();const b=client(backend);b.commands.patch([id],{y:150});await b.saver.flush();const restored=client(backend,draft);await restored.saver.flush();assert.equal(restored.saver.state.phase,'clean');assert.equal(restored.store.getSnapshot().nodes[id].x,60);assert.equal(restored.store.getSnapshot().nodes[id].y,150);assert.equal(backend.version,3);await b.saver.stop();await restored.saver.stop();});
test('local edits made during an operation request are preserved and sent in the next operation',async()=>{const backend=server(initial()),id=Object.keys(backend.scene.nodes)[0];let release!:()=>void;const gate=new Promise<void>(r=>{release=r;});let calls=0;const a=client(backend,undefined,async p=>{calls++;if(calls===1)await gate;return backend.save(p);});a.commands.patch([id],{x:50});const saving=a.saver.flush();await new Promise(r=>setTimeout(r,0));a.commands.patch([id],{y:180});release();await saving;assert.equal(backend.scene.nodes[id].x,50);assert.equal(backend.scene.nodes[id].y,180);assert.equal(calls,2);assert.equal(a.saver.state.phase,'clean');await a.saver.stop();});
test('remote changes are not written into the local operation queue and conflicting undo entries are removed',async()=>{const backend=server(initial()),a=client(backend),id=Object.keys(backend.scene.nodes)[0];a.commands.patch([id],{x:50});await a.saver.flush();const b=client(backend);b.commands.patch([id],{x:100});await b.saver.flush();a.saver.receiveRemote(backend.scene,backend.version,'test');assert.equal(a.saver.dirty,false);assert.equal(a.store.canUndo,false);assert.equal(a.store.getSnapshot().nodes[id].x,100);await a.saver.stop();await b.saver.stop();});
test('failed local persistence prevents sending any operations',async()=>{let calls=0;const scene=initial(),store=new DocumentStore(scene),saver=new CollaborativeSave({store,draft:{scene,baseVersion:1,localSequence:1,savedAt:''},automatic:false,persist:async()=>{throw new Error('quota');},prepare:async s=>s,save:async()=>{calls++;throw new Error();},rename:async()=>{},onState:()=>{}});await saver.flush();assert.equal(calls,0);assert.equal(saver.state.phase,'local-error');await saver.stop();});
test('definitively rejected deltas rebuild on retry and reload without losing edits or reusing the rejected id',async()=>{
 for(const reload of [false,true]){
  const backend=server(initial()),id=Object.keys(backend.scene.nodes)[0],requests:PendingOperation[]=[];
  const save=async(p:PendingOperation)=>{requests.push(structuredClone(p));if(requests.length===1)throw Object.assign(new Error('invalid scene'),{status:400,code:'SCENE_INVALID'});return backend.save(p);};
  let a=client(backend,undefined,save);a.commands.patch([id],{x:60});await a.saver.flush();
  assert.equal(a.saver.state.phase,'error');assert.equal(a.persisted.collaboration?.pending,undefined);assert.equal(a.store.getSnapshot().nodes[id].x,60);
  a.commands.patch([id],{y:150});await a.saver.localSettled();
  if(reload){const draft=a.persisted;await a.saver.stop();a=client(backend,draft,save);}
  await a.saver.retry();assert.equal(a.saver.state.phase,'clean');assert.equal(backend.scene.nodes[id].x,60);assert.equal(backend.scene.nodes[id].y,150);
  assert.notEqual(requests[0].mutationId,requests[1].mutationId);assert.equal(backend.version,2);await a.saver.stop();
 }
});
test('reordered structural arrays conflict and unsafe property names are rejected',()=>{const before=initial(),after=structuredClone(before);after.pages[0].name='Renamed';const remote=structuredClone(before);remote.pages[0].name='Other';assert.throws(()=>applyChanges(remote,diffScene(before,after)));assert.throws(()=>applyChanges(before,[{path:['nodes','__proto__','polluted'],hadBefore:false,before:null,hasAfter:true,after:true}]));assert.equal(({} as any).polluted,undefined);});
test('prototype start frame saves, changes and undoes while another author edits geometry',async()=>{
 const scene=initial(),aFrame=makeNode('frame','page_main'),bFrame=makeNode('frame','page_main');
 for(const n of [aFrame,bFrame]){scene.nodes[n.id]=n;scene.pages[0].children.push(n.id);}
 const backend=server(scene),a=client(backend),b=client(backend);
 a.commands.prototypeStart(aFrame.id);b.commands.patch([bFrame.id],{x:420});await b.saver.flush();await a.saver.flush();
 assert.equal(a.saver.state.phase,'clean');assert.equal(backend.scene.prototype?.startFrameId,aFrame.id);assert.equal(backend.scene.nodes[bFrame.id].x,420);
 a.commands.prototypeStart(bFrame.id);await a.saver.flush();assert.equal(backend.scene.prototype?.startFrameId,bFrame.id);
 a.store.undo();await a.saver.flush();assert.equal(backend.scene.prototype?.startFrameId,aFrame.id);
 a.store.undo();await a.saver.flush();assert.equal(backend.scene.prototype,undefined);assert.equal(backend.scene.nodes[bFrame.id].x,420);
 await a.saver.stop();await b.saver.stop();
});
test('allowing the prototype configuration never permits unsafe nested property paths',()=>{
 const scene=initial();scene.prototype={startFrameId:'frame_one'};
 for(const path of [['__proto__','polluted'],['constructor','prototype','polluted'],['prototype','__proto__','polluted'],['prototype','constructor'],['prototype','prototype'],['nodes','prototype','polluted']])
  assert.throws(()=>applyChanges(scene,[{path,hadBefore:false,before:null,hasAfter:true,after:true}]));
 assert.equal(({} as Record<string,unknown>).polluted,undefined);
});

test('two authors rebase separate text edits after disconnect and keep overlapping edits recoverable',async()=>{
 const base=initial(),n=makeNode('text','page_main');n.text!.content='ABCDEF';
 base.pages[0].children=[n.id];base.nodes={[n.id]:n};
 const backend=server(base),a=client(backend),b=client(backend);
 function edit(c:typeof a,content:string){c.commands.patch([n.id],{text:{...n.text!,content}});}
 edit(a,'甲ABCDEF');edit(b,'ABCDEF乙');
 await b.saver.localSettled();await b.saver.stop();await a.saver.flush();
 const restored=client(backend,b.persisted);
 restored.saver.receiveRemote(backend.scene,backend.version,'test');
 await restored.saver.flush();
 assert.equal(backend.scene.nodes[n.id].text!.content,'甲ABCDEF乙');
 a.saver.receiveRemote(backend.scene,backend.version,'test');
 edit(a,'甲AB一DEF乙');edit(restored,'甲AB二DEF乙');await a.saver.flush();
 restored.saver.receiveRemote(backend.scene,backend.version,'test');await restored.saver.localSettled();
 assert.equal(restored.saver.state.phase,'conflict');
 assert.equal(restored.persisted.scene.nodes[n.id].text!.content,'甲AB二DEF乙');
 assert.equal(backend.scene.nodes[n.id].text!.content,'甲AB一DEF乙');
 await a.saver.stop();await restored.saver.stop();
});

test('逐字段解决同层冲突，拒绝过期确认并保留两边的独立修改',async()=>{
 const db=server(initial()),a=client(db),b=client(db),id=Object.keys(db.scene.nodes)[0];
 a.commands.patch([id],{x:46,y:77,opacity:.4});
 b.commands.patch([id],{x:93,y:99,width:250});await b.saver.flush();
 a.saver.receiveRemote(db.scene,db.version,'test');
 const plan=a.saver.compare({scene:db.scene,version:db.version,name:'test'});
 assert.deepEqual(plan.rows.map(r=>r.field).sort(),['横坐标 X','纵坐标 Y'].sort());
 const choices=new Map(plan.rows.map(r=>[r.key,r.field==='横坐标 X'?'local' as const:'remote' as const]));
 await assert.rejects(plan.confirm(choices,db.version+1),/重新比较/);
 await assert.rejects(plan.confirm(new Map(),db.version),/逐项确认/);
 assert.equal(db.version,2);
 await plan.confirm(choices,db.version);
 const n=db.scene.nodes[id];
 assert.deepEqual([n.x,n.y,n.width,n.opacity],[46,99,250,.4]);
 assert.equal(db.version,3);assert.equal(a.saver.dirty,false);
 await a.saver.stop();await b.saver.stop();
});

test('409 后全部保留云端不重复写版本',async()=>{
 const db=server(initial()),a=client(db),b=client(db),id=Object.keys(db.scene.nodes)[0];
 a.commands.patch([id],{x:50});b.commands.patch([id],{x:60});await b.saver.flush();await a.saver.flush();
 const plan=a.saver.compare({scene:db.scene,version:db.version,name:'test'});
 await plan.confirm(new Map([[plan.rows[0].key,'remote']]),db.version);
 assert.equal(db.version,2);assert.equal(a.saver.dirty,false);assert.equal(a.store.getSnapshot().nodes[id].x,60);
 await a.saver.stop();await b.saver.stop();
});
