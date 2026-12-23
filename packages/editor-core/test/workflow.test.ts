import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertDocument,type DesignDocument} from '@design/document';
import {DocumentStore,DesignerCommands} from '../src';

function setup(){const doc:unknown=JSON.parse(readFileSync(new URL('../../../contracts/sample.workflow.document.json',import.meta.url),'utf8'));assertDocument(doc);const store=new DocumentStore(doc);return {store,c:new DesignerCommands(store)};}
function cardButtons(doc:DesignDocument){return doc.nodes.frame_list.children.map(id=>{const card=doc.nodes[id],button=card.children.map(key=>doc.nodes[key]).find(n=>n.name==='卡片操作')!;return {card,button};});}

test('resizing an auto-layout card propagates free-frame constraints through component instances',()=>{
 const {store,c}=setup(),before=store.getSnapshot();c.patch(['frame_board'],{width:980});let doc=store.getSnapshot();
 assert.equal(doc.nodes.frame_list.width,720);for(const {card,button} of cardButtons(doc)){assert.equal(card.width,720);assert.equal(button.x,552);assert.ok(button.x+button.width<=card.width);}
 // Component propagation on a later unrelated edit must not undo the computed geometry.
 c.patch(['text_title'],{text:{...doc.nodes.text_title.text!,content:'新的页面标题'}});doc=store.getSnapshot();for(const {button} of cardButtons(doc))assert.equal(button.x,552);
 assert.equal(doc.nodes.component_card.width,860);assertDocument(doc);store.undo();store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();assert.equal(cardButtons(store.getSnapshot())[0].button.x,552);
});

test('explicit child geometry stays authoritative during parent layout resize',()=>{
 const {store,c}=setup(),button=cardButtons(store.getSnapshot())[0].button;
 c.commit(doc=>{doc.nodes.frame_board.width=980;doc.nodes[button.id].x=500;});
 assert.equal(store.getSnapshot().nodes[button.id].x,500);assert.equal(cardButtons(store.getSnapshot())[0].card.width,720);
});

test('workflow variant, duplicate, boolean, undo and portable snapshot preserve references',()=>{
 const {store,c}=setup(),before=store.getSnapshot(),entry=Object.values(before.nodes).find(n=>n.name==='创建项目入口')!,secondary=Object.values(before.nodes).find(n=>n.componentVariant?.values.样式==='次要')!;
 c.switchInstance(entry.id,secondary.id);let doc=store.getSnapshot();assert.equal(doc.nodes[doc.nodes[entry.id].children[0]].text!.content,'创建项目');assert.equal(doc.nodes[entry.id].interactions?.[0].targetId,'frame_dialog');
 const [board,dialog]=c.duplicate(['frame_board','frame_dialog']);doc=store.getSnapshot();const duplicateEntry=doc.nodes[board].children.map(id=>doc.nodes[id]).find(n=>n.name==='创建项目入口')!;assert.equal(duplicateEntry.interactions?.[0].targetId,dialog);
 assert.ok(Object.values(doc.nodes).some(n=>n.boolean?.operands.length===2));assertDocument(JSON.parse(JSON.stringify(doc)));store.undo();store.undo();assert.deepEqual(store.getSnapshot(),before);
});
