import test from 'node:test';
import assert from 'node:assert/strict';
import {fileMenu,projectMenu,folderDescendants} from '../src/workspace-menu';
test('file menus preserve viewer and team ownership boundaries in both entry points',()=>{
 for(const role of ['owner','editor','viewer']){
  const menu=fileMenu({role}),action=(id:string)=>menu.find(i=>i.id===id);
  assert.equal(action('edit')?.disabled,role==='viewer');assert.equal(action('rename')?.disabled,role!=='owner');assert.equal(action('trash')?.disabled,role!=='owner');
  assert.equal(!!action('share'),role==='owner');assert.equal(action('export')?.disabled,false);
  assert.equal(fileMenu({role},true).length,role==='owner'?1:0);
 }
 assert.equal(fileMenu({role:'owner',teamId:'team'}).find(i=>i.id==='moveFolder')?.disabled,true);
});
test('project targets exclude an entire subtree and tolerate malformed cyclic inputs',()=>{
 assert.deepEqual([...folderDescendants([{id:'a',parentId:'c'},{id:'b',parentId:'a'},{id:'c',parentId:'b'},{id:'d',parentId:''}],'a')].sort(),['a','b','c']);
 assert.ok(projectMenu().some(i=>i.id==='createFile'));assert.ok(projectMenu().some(i=>i.id==='move'));
});
