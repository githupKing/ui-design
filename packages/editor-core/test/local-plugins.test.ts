import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {installLocalPlugin,listLocalPlugins,readLocalPlugin,removeLocalPlugin}=
 createRequire(import.meta.url)('../../../apps/editor/src/local-plugins.ts') as typeof import('../../../apps/editor/src/local-plugins');

const pkg={name:'检查图层',main:'mg.closePlugin()',target:'mastergo' as const,ui:'',api:'1.0.0',origins:[]};
test('local installs stay per owner, deduplicate identical files, and preserve same-name variants',async()=>{
 const first=await installLocalPlugin('a',pkg);
 assert.deepEqual(await installLocalPlugin('a',{...pkg}),first);
 assert.deepEqual(await listLocalPlugins('a'),[first]);
 const next=await installLocalPlugin('a',{...pkg,main:'mg.notify("v2")'});
 assert.notEqual(first.id,next.id);
 assert.equal((await listLocalPlugins('a')).length,2);
 assert.deepEqual(await listLocalPlugins('b'),[]);
 await assert.rejects(readLocalPlugin('b',first.id),/移除/);
 await installLocalPlugin('b',pkg);
 await removeLocalPlugin('a',first.id);
 assert.deepEqual(await readLocalPlugin('b',first.id),pkg);
 assert.deepEqual(await listLocalPlugins('a'),[next]);
 await assert.rejects(readLocalPlugin('a',first.id),/移除/);
});
test('native and compatible programs are checked on installation and before use',async()=>{
 await assert.rejects(installLocalPlugin('',pkg),/登录/);
 await assert.rejects(installLocalPlugin('c',{...pkg,origins:['https://api.mastergo.com']}),/MasterGo/);
 await assert.rejects(installLocalPlugin('c',{name:'bad',source:' '}),/无效/);
 const native={name:'脚本',source:'await jiezhou.getSelection()'};
 const entry=await installLocalPlugin('c',native);
 assert.equal(entry.target,'jiezhou');
 assert.deepEqual(await readLocalPlugin('c',entry.id),native);
 const fig=await installLocalPlugin('c',{...pkg,target:'figma',main:'figma.closePlugin()'});
 assert.equal(fig.target,'figma');
 await new Promise<void>((resolve,reject)=>{
   const req=indexedDB.open('jiezhou-plugins');
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('programs','readwrite');
     tx.objectStore('programs').put({...native,source:'changed'},['c',entry.id]);
     tx.oncomplete=()=>{db.close();resolve();};
     tx.onabort=()=>reject(tx.error);
   };
 });
 await assert.rejects(readLocalPlugin('c',entry.id),/变化/);
});
