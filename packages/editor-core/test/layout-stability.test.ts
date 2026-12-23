import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,frameColumns,type DesignDocument} from '@design/document';
import {makeNode,DocumentStore,defaultLayout} from '../src';
import {defaultLayoutItem,resolveLayout} from '../src/layout';
import {toCSS} from '../../inspector/src';

function fixture(){
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'页面',children:[]}],nodes:{},styles:{}};
 const grid=makeNode('frame','page',{width:340,height:220});
 grid.layout={...defaultLayout(),mode:'horizontal',gap:10,padding:[10,10,10,10],columns:3,minColumnWidth:90,wrap:true,heightMode:'hug'};
 doc.nodes[grid.id]=grid;doc.pages[0].children.push(grid.id);
 const cards=[140,0,0].map(minWidth=>{
  const n=makeNode('frame',grid.id,{width:60,height:30});
  n.layoutItem={...defaultLayoutItem(),widthMode:'fill',minWidth};
  doc.nodes[n.id]=n;grid.children.push(n.id);return n;
 });
 return {doc,grid,cards};
}

test('track capacity follows minimums and real fixed bounds without erasing requested spans',()=>{
 const {doc,grid,cards:[a,b,c]}=fixture();
 resolveLayout(doc);assertDocument(doc);
 assert.deepEqual([a.width,b.x,c.x,c.y,grid.height],[155,175,10,50,90]);
 assert.match(toCSS(doc,grid.id),/repeat\(2,/);
 grid.width=460;resolveLayout(doc);
 assert.deepEqual([a.width,b.x,c.x,grid.height],[140,160,310,50]);
 grid.width=340;a.layoutItem!.columnSpan=2;resolveLayout(doc);
 assert.equal(a.width,210);assert.equal(frameColumns(doc,grid)?.count,3);
 grid.width=100;resolveLayout(doc);
 assert.equal(frameColumns(doc,grid)?.overflow,true);
 assert.ok(a.y+a.height<b.y);assert.equal(a.width,140);
 assert.match(toCSS(doc,a.id),/grid-column: span 1/);
 grid.width=340;resolveLayout(doc);assert.equal(a.width,210);
 a.layoutItem={...defaultLayoutItem()};a.width=50;a.height=125;a.rotation=90;
 resolveLayout(doc);assert.equal(frameColumns(doc,grid)?.count,2);
 a.visible=false;resolveLayout(doc);assert.equal(frameColumns(doc,grid)?.count,3);
 a.visible=true;a.layoutItem.position='absolute';resolveLayout(doc);
 assert.equal(frameColumns(doc,grid)?.count,3);
});

test('nested wrapping, auto-height text and stretched siblings shrink again after widening',()=>{
 const {doc,grid,cards:[a,b,c]}=fixture();
 a.layout={...defaultLayout(),mode:'vertical',heightMode:'hug',padding:[5,5,5,5]};
 const txt=makeNode('text',a.id,{width:60,height:30});
 txt.textAutoWidth=false;txt.textAutoHeight=true;txt.layoutItem={...defaultLayoutItem(),widthMode:'fill'};
 a.children=[txt.id];doc.nodes[txt.id]=txt;
 b.layoutItem!.alignSelf='stretch';b.layoutItem!.minHeight=38;
 const outer=makeNode('frame','page',{width:340,height:240});
 outer.layout={...defaultLayout(),mode:'vertical',heightMode:'hug',padding:[0,0,0,0]};
 outer.children=[grid.id];doc.pages[0].children=[outer.id];doc.nodes[outer.id]=outer;
 grid.parentId=outer.id;grid.layoutItem={...defaultLayoutItem(),widthMode:'fill'};
 const measure=()=>txt.width<180?92:20;
 for(const width of [340,680,340,680]){
  outer.width=width;
  resolveLayout(doc,measure);assertDocument(doc);
  assert.equal(a.height,measure()+10);
  assert.equal(b.height,width===340?102:38);
  assert.equal(outer.height,grid.height);
  assert.equal(outer.height,width===340?162:58);
  if(width===340)assert.ok(c.y>=a.y+a.height+10);
  const old=structuredClone(doc);resolveLayout(doc,measure);assert.deepEqual(doc,old);
 }
});

test('large shared snapshots retain useful local undo, trim at 200, and branch safely',()=>{
 const {doc,grid}=fixture();
 for(let i=0;i<15;i++){
  const n=makeNode('text','page');n.text!.content='字'.repeat(90000);
  doc.nodes[n.id]=n;doc.pages[0].children.push(n.id);
 }
 const store=new DocumentStore(doc,{validateEdits:false});
 for(let i=1;i<=220;i++)store.patchExisting([grid.id],draft=>{draft.nodes[grid.id].x=i;});
 let steps=0;
 while(store.canUndo){store.undo();steps++;assert.equal(store.getSnapshot().nodes[grid.id].x,220-steps);}
 assert.equal(steps,200);store.redo();
 store.execute(d=>{d.nodes[grid.id].x=800;});assert.equal(store.canRedo,false);
 store.undo();assert.equal(store.getSnapshot().nodes[grid.id].x,21);
 store.redo();store.validateNow();
});
