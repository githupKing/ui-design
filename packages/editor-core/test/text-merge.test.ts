import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeText,applyChanges,diffScene,type DesignDocument,type DesignNode} from '@design/document';
import {DocumentStore,makeNode} from '../src/index';
type Text=NonNullable<DesignNode['text']>;
const cases=JSON.parse(readFileSync(new URL('../../../contracts/text-merge.cases.json',import.meta.url),'utf8')) as {name:string;before:Text;local:Text;remote:Text;expected?:Text;conflict?:boolean}[];
for(const c of cases)test(`text merge: ${c.name} in either arrival order`,()=>{
 for(const [a,b] of [[c.local,c.remote],[c.remote,c.local]])if(c.conflict)assert.throws(()=>mergeText(c.before,a,b),/CONFLICT/);else assert.deepEqual(mergeText(c.before,a,b),c.expected);
});
test('rebase and personal undo preserve another author’s text insertion',()=>{
 const n=makeNode('text','page_main');n.text!.content='Hello world';
 const initial:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}};
 const store=new DocumentStore(initial);store.execute(d=>{d.nodes[n.id].text!.content='Hello brave world';});
 const local=store.getSnapshot(),remote=structuredClone(initial);remote.nodes[n.id].text!.content='Hello world!';
 const merged=applyChanges(remote,diffScene(initial,local));assert.equal(merged.nodes[n.id].text!.content,'Hello brave world!');
 store.rebaseSnapshot(merged);assert.equal(store.canUndo,true);store.undo();assert.equal(store.getSnapshot().nodes[n.id].text!.content,'Hello world!');
 store.redo();assert.equal(store.getSnapshot().nodes[n.id].text!.content,'Hello brave world!');
});
test('personal undo removes several local text hunks while retaining intervening remote edits',()=>{
 const n=makeNode('text','page_main');n.text!.content='abcdefghij';const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_main',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}},store=new DocumentStore(doc);
 store.execute(d=>{d.nodes[n.id].text!.content='AbcdefghiJ';});const local=store.getSnapshot(),remote=structuredClone(doc);remote.nodes[n.id].text!.content='abcDEfghij';store.rebaseSnapshot(applyChanges(remote,diffScene(doc,local)));
 assert.equal(store.getSnapshot().nodes[n.id].text!.content,'AbcDEfghiJ');store.undo();assert.equal(store.getSnapshot().nodes[n.id].text!.content,'abcDEfghij');store.redo();assert.equal(store.getSnapshot().nodes[n.id].text!.content,'AbcDEfghiJ');
});
test('three authors editing disjoint positions converge across every arrival order',()=>{
 const before={content:'abcdefghijklmnop'} as Text,versions=['AbcdefghijklmnopZ','abcDefghijKlmnoP','abcdefGhiJklMnop'].map(content=>({content}) as Text);
 const results=new Set<string>();for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){let current=before;for(const i of order)current=mergeText(before,versions[i],current);results.add(current.content);}assert.deepEqual([...results],['AbcDefGhiJKlMnoPZ']);
});
