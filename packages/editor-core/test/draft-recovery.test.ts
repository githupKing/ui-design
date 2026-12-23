import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSampleDocument} from '@design/document';
import {DraftRepository,CloudSave,CollaborativeSave,DocumentStore,makeNode,type Draft} from '../src';

test('draft box isolates accounts, preserves cloud recovery queues and supports recoverable trash',async()=>{
 const repository=new DraftRepository(),key='draft_00000000-0000-4000-8000-000000000001',file='00000000-0000-4000-8000-000000000002';
 const draft:Draft={scene:createSampleDocument(),title:'本机设计',baseVersion:0,localSequence:1,savedAt:'2026-12-04T09:00:00Z'};
 await repository.write('drafts-alice',key,draft);await repository.write('drafts-bob',key,{...draft,title:'其他账号'});
 await repository.write('drafts-alice',file+'::pending',{...draft,pendingSave:{scene:draft.scene,baseVersion:2,mutationId:'receipt',sequence:1}});
 await repository.write('drafts-alice',file+'::saved',{...draft,confirmedSequence:1});
 assert.deepEqual((await repository.list('drafts-alice')).map(d=>d.title),['本机设计','本机设计']);
 assert.equal((await repository.list('drafts-bob')).length,1);
 assert.equal((await repository.list('drafts-alice-suffix')).length,0);
 await repository.trash('drafts-alice',key,true);
 // An already open editor may still autosave after the draft is moved to trash.
 await repository.write('drafts-alice',key,{...draft,title:'稍后写入',localSequence:2});
 assert.ok((await repository.read('drafts-alice',key))?.trashedAt);
 await repository.trash('drafts-alice',key,false);
 assert.equal((await repository.read('drafts-alice',key))?.trashedAt,undefined);
 assert.equal((await repository.read('drafts-alice',key))?.title,'稍后写入');
 await assert.rejects(repository.trash('drafts-alice',file+'::pending',true));
 assert.equal((await repository.read('drafts-alice',file+'::pending'))?.pendingSave?.mutationId,'receipt');
 assert.equal((await repository.read('drafts-bob',key))?.title,'其他账号');await repository.close();
});

test('a new tab finds closed-tab and legacy drafts, isolated by account, file and current tab',async()=>{
 const scene=createSampleDocument(),dirty:Draft={scene,baseVersion:4,localSequence:2,confirmedSequence:1,savedAt:'2026-12-02T08:00:00Z'};
 const first=new DraftRepository();
 await first.write('recovery-user','file-a::closed-tab',dirty);
 await first.write('recovery-user','file-a::this-tab',dirty);
 await first.write('other-user','file-a::closed-tab',dirty);
 await first.write('recovery-user','file-ab::other-file',dirty);
 await first.write('recovery-user','file-a::clean',{...dirty,confirmedSequence:2});
 await first.write('recovery-user','file-a',{...dirty,confirmedSequence:2,pendingSave:{scene,baseVersion:4,sequence:2,mutationId:'legacy-receipt'},savedAt:'2026-12-02T07:00:00Z'});
 await first.close();const reopened=new DraftRepository();
 const found=await reopened.recoverable('recovery-user','file-a','file-a::this-tab');
 assert.deepEqual(found.map(item=>item.key),['file-a::closed-tab','file-a']);
 assert.equal(found[1].draft.pendingSave?.mutationId,'legacy-receipt');
 assert.deepEqual(await reopened.read('recovery-user','file-a::closed-tab'),dirty);
 await reopened.close();
});

test('viewer saves preserve local pending data but cannot flush or retry writes, including legacy queues',async()=>{
 for(const Saver of [CloudSave,CollaborativeSave]){
  const scene=createSampleDocument(),draft:Draft={scene,baseVersion:1,localSequence:1,savedAt:''};let requests=0,persisted=0;
  const saver=new Saver({store:new DocumentStore(scene),draft,readOnly:true,automatic:false,persist:async()=>{persisted++;},prepare:async s=>s,save:async()=>{requests++;return {version:2,committedVersion:2,scene};},rename:async()=>{requests++;},onState:()=>{}});
  await saver.start();await saver.flush();await saver.retry();assert.equal(requests,0);assert.ok(persisted);assert.equal(saver.dirty,true);await saver.stop();
 }
});

test('large remote additions keep bounded undo history and never undo remote text',()=>{
 const store=new DocumentStore(createSampleDocument());
 for(let i=1;i<=50;i++)store.updateGeometry('rect_button',{x:i});
 const remote=structuredClone(store.getSnapshot());
 for(let i=0;i<10;i++){const node=makeNode('text',remote.pages[0].id);node.id='remote_'+i;node.text!.content='a'.repeat(100000);remote.nodes[node.id]=node;remote.pages[0].children.push(node.id);}
 store.rebaseSnapshot(remote);let count=0;
 while(store.canUndo){store.undo();count++;assert.equal(store.getSnapshot().nodes.remote_0.text?.content.length,100000);}
 assert.ok(count>0&&count<=20,`retained ${count} one-megabyte snapshots`);
});
