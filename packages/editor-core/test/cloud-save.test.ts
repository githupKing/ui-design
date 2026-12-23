import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudSave, DocumentStore, designerSample, type Draft, type PendingSave } from '../src/index';
function initial():Draft{return {scene:designerSample(),baseVersion:1,localSequence:0,confirmedSequence:0,title:'A',serverTitle:'A',savedAt:new Date().toISOString()};}
function deferred<T>(){let resolve!:(value:T)=>void,reject!:(error:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function change(store:DocumentStore,name:string){store.execute(d=>{d.pages[0].name=name;});}
function setup(overrides:Partial<ConstructorParameters<typeof CloudSave>[0]>={}){
  const draft=overrides.draft||initial(),store=overrides.store||new DocumentStore(draft.scene),writes:Draft[]=[],requests:PendingSave[]=[];
  const saver=new CloudSave({store,draft,persist:async d=>{writes.push(structuredClone(d));},prepare:async d=>d,save:async p=>{requests.push(p);return {version:p.baseVersion+1};},rename:async()=>{},onState:()=>{},automatic:false,...overrides});return {saver,store,writes,requests};
}
test('edits made during an in-flight save are saved with a new version and request ID',async()=>{
  const gate=deferred<{version:number}>(),sent=deferred<void>(),requests:PendingSave[]=[];
  const {saver,store,writes}=setup({save:async p=>{requests.push(p);if(requests.length===1){sent.resolve();return gate.promise;}return {version:p.baseVersion+1};}});
  await saver.start();change(store,'first');const running=saver.flush();await sent.promise;
  assert.equal(writes.at(-1)?.pendingSave?.mutationId,requests[0].mutationId,'pending payload must be durable before sending');
  change(store,'second');gate.resolve({version:2});await running;
  assert.equal(requests.length,2);assert.equal(requests[0].scene.pages[0].name,'first');assert.equal(requests[1].scene.pages[0].name,'second');assert.notEqual(requests[0].mutationId,requests[1].mutationId);assert.equal(requests[1].baseVersion,2);assert.equal(saver.state.version,3);assert.equal(saver.dirty,false);await saver.stop();
});
test('response loss and reload retry the exact persisted payload, then save newer local edits',async()=>{
  const {saver,store}=setup({save:async()=>{throw new TypeError('network');}});await saver.start();change(store,'sent');await saver.flush();const pending=saver.snapshot().pendingSave!;
  change(store,'new local edit');const recovered=saver.snapshot();await saver.stop();
  const next=setup({draft:recovered,remoteVersion:2});await next.saver.start();await next.saver.flush();
  assert.deepEqual(next.requests[0],pending);assert.equal(next.requests[1].baseVersion,2);assert.equal(next.requests[1].scene.pages[0].name,'new local edit');assert.equal(next.saver.state.phase,'clean');await next.saver.stop();
});
test('version conflict preserves local work and cannot rebase by retry or further editing',async()=>{
  let calls=0;const {saver,store}=setup({save:async()=>{calls++;throw {status:409,code:'VERSION_CONFLICT'};}});await saver.start();change(store,'local');await saver.flush();const pending=saver.snapshot().pendingSave;change(store,'another');await saver.retry();await saver.flush();assert.equal(calls,1);assert.equal(saver.state.phase,'conflict');assert.equal(saver.snapshot().baseVersion,1);assert.deepEqual(saver.snapshot().pendingSave,pending);assert.equal(saver.snapshot().scene.pages[0].name,'another');await saver.stop();
});
test('failed local persistence prevents HTTP and can be retried even for a clean document',async()=>{
  let fail=true,calls=0;const {saver}=setup({persist:async()=>{if(fail)throw Error('quota');},save:async p=>{calls++;return {version:p.baseVersion+1};}});await assert.rejects(saver.start());assert.equal(saver.state.phase,'local-error');assert.equal(calls,0);fail=false;await saver.retry();assert.equal(saver.state.localFailed,false);assert.equal(saver.state.phase,'clean');await saver.stop();
});
test('recovered pending acknowledgment older than observed cloud version stops subsequent writes',async()=>{
  const d=initial();d.localSequence=2;d.pendingSave={scene:d.scene,sequence:1,baseVersion:1,mutationId:'persisted-request'};const {saver,requests}=setup({draft:d,remoteVersion:3});await saver.start();await saver.flush();assert.equal(requests.length,1);assert.equal(saver.state.phase,'conflict');assert.equal(saver.snapshot().confirmedSequence,1);assert.equal(saver.dirty,true);await saver.stop();
});
test('rename during a scene request is saved without incrementing the scene version again',async()=>{
  const gate=deferred<{version:number}>(),sent=deferred<void>(),names:string[]=[];const {saver,store}=setup({save:async()=>{sent.resolve();return gate.promise;},rename:async n=>{names.push(n);}});await saver.start();change(store,'edited');const running=saver.flush();await sent.promise;saver.rename('renamed');gate.resolve({version:2});await running;assert.deepEqual(names,['renamed']);assert.equal(saver.state.version,2);assert.equal(saver.dirty,false);await saver.stop();
});
