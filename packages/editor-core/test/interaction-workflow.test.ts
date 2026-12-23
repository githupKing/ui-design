import test from 'node:test';
import assert from 'node:assert/strict';
import {editTextContent,formatTextRange,type DesignDocument} from '@design/document';
import {defaultLayout,DesignerCommands,DocumentStore,makeNode} from '../src';
import {siblingSelection} from '../src/selection';
import {resolveShortcut,type ShortcutKey} from '../src/shortcuts';
import {commonTextStyle,textStyleChange,typographyChanges} from '../src/typography';
import {constraintChanges,inspectorTargets} from '../src/inspector-targets';

function scene(){
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page_workflow',name:'交互测试',children:[]}],nodes:{},styles:{}};
 const add=(type:Parameters<typeof makeNode>[0],parentId=doc.pages[0].id)=>{
   const node=makeNode(type,parentId,{width:100,height:type==='line'?0:50});
   doc.nodes[node.id]=node;
   (doc.nodes[parentId]?.children||doc.pages[0].children).push(node.id);
   return node;
 };
 const frame=add('frame'),first=add('text',frame.id),middle=add('rect',frame.id),last=add('text',frame.id);
 return {doc,frame,first,middle,last,add};
}

test('Tab respects layer order, wraps and skips hidden layers and locks without leaving the parent',()=>{
 const {doc,first,middle,last,frame,add}=scene();
 const other=add('frame');
 assert.deepEqual(siblingSelection(doc,[other.id]),[frame.id]);
 assert.deepEqual(siblingSelection(doc,[last.id]),[middle.id]);
 assert.deepEqual(siblingSelection(doc,[middle.id],true),[last.id]);
 assert.deepEqual(siblingSelection(doc,[first.id]),[last.id]);
 middle.visible=false;
 assert.deepEqual(siblingSelection(doc,[last.id]),[first.id]);
 first.locked=true;
 assert.deepEqual(siblingSelection(doc,[last.id]),[last.id]);
 frame.locked=true;
 assert.deepEqual(siblingSelection(doc,[first.id]),[first.id]);
});

test('both keymaps reserve Tab for selected canvas layers only and suppress IME/repeat actions',()=>{
 const e:ShortcutKey={key:'Tab',shiftKey:false,metaKey:false,ctrlKey:false,altKey:false};
 for(const compatible of [true,false]){
   const resolve=(extra:Partial<ShortcutKey>,selected=true)=>resolveShortcut({...e,...extra},false,compatible,selected);
   assert.equal(resolve({}),'nextSibling');
   assert.equal(resolve({shiftKey:true}),'previousSibling');
   assert.equal(resolve({},false),'panels');
   assert.equal(resolve({shiftKey:true},false),undefined);
   assert.equal(resolve({key:'Backslash',code:'Backslash',metaKey:true}),'panels');
   for(const props of [{ctrlKey:true},{altKey:true},{isComposing:true},{keyCode:229},{repeat:true}])assert.equal(resolve(props),undefined);
 }
});

test('partial typography reads only intersecting UTF-16 ranges and preserves independent overrides',()=>{
 const {first}=scene(),text={...first.text!,fontWeight:400,content:'周末\n山野\u{1f332}日落'};
 const styled={...text,runs:formatTextRange(text,3,7,{fontWeight:700,color:'#334455FF'})};
 assert.equal(commonTextStyle(styled,3,7).fontWeight,700);
 assert.equal(commonTextStyle(styled,0,3).fontWeight,400);
 assert.equal(commonTextStyle(styled,2,4).fontWeight,undefined);
 assert.equal(commonTextStyle(styled,7,8).color,text.color);
 assert.throws(()=>formatTextRange(styled,3,6,{italic:true}));
 const base=textStyleChange(styled,{fontWeight:500},true).text;
 assert.deepEqual(base.runs,styled.runs);
 assert.equal(commonTextStyle(base,0,3).fontWeight,500);
 const unified=textStyleChange(styled,{fontWeight:500}).text;
 assert.equal(commonTextStyle(unified).fontWeight,500);
 assert.deepEqual(unified.runs,[{start:3,end:7,style:{color:'#334455FF'}}]);
 assert.equal(commonTextStyle(editTextContent(styled,'去'+text.content),4,8).fontWeight,700);
});

test('mixed batches skip locked text, do not descend into buttons and undo all eligible edits together',()=>{
 const {doc,frame,first,middle,last,add}=scene();
 const button=add('frame',frame.id),inside=add('text',button.id);
 last.locked=true;
 const ids=[first.id,middle.id,last.id,button.id];
 const {geometry,texts}=inspectorTargets(doc,ids);
 assert.deepEqual(texts,[first.id]);
 assert.deepEqual(geometry.x.map(n=>n.id),[first.id,middle.id,button.id]);
 const store=new DocumentStore(doc),commands=new DesignerCommands(store),before=store.getSnapshot();
 commands.patchMany(typographyChanges(before,texts,{fontSize:27}));
 assert.equal(store.getSnapshot().nodes[first.id].text!.fontSize,27);
 for(const node of [middle,button,last,inside])assert.deepEqual(store.getSnapshot().nodes[node.id],before.nodes[node.id]);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
 button.locked=true;
 assert.deepEqual(inspectorTargets(doc,[inside.id,last.id]).texts,[]);
});

test('batch geometry filters flow, stretch, auto height, lines and nested double transforms',()=>{
 const {doc,frame,first,middle,last,add}=scene();
 const rule=add('line',frame.id),ids=[first.id,middle.id,last.id,rule.id];
 first.textAutoHeight=true;last.textAutoWidth=true;
 const plain=inspectorTargets(doc,ids);
 assert.deepEqual(plain.geometry.height.map(n=>n.id),[middle.id]);
 assert.equal(plain.geometry.width.length,4);
 assert.deepEqual(inspectorTargets(doc,[frame.id,...ids]).geometry.width.map(n=>n.id),[frame.id]);
 frame.layout={...defaultLayout(),mode:'horizontal',align:'stretch'};
 middle.layoutItem={position:'absolute',widthMode:'fixed',heightMode:'fixed',minWidth:0,maxWidth:1000,minHeight:0,maxHeight:1000,grow:1};
 const batch=inspectorTargets(doc,ids);
 for(const list of [batch.geometry.x,batch.geometry.y,batch.geometry.height,batch.constraints])assert.deepEqual(list.map(n=>n.id),[middle.id]);
});

test('batch constraints preserve the other axis of each individual layer',()=>{
 const {first,last}=scene();
 first.constraints={horizontal:'end',vertical:'stretch'};
 last.constraints={horizontal:'center',vertical:'scale'};
 assert.deepEqual(constraintChanges([first,last],'horizontal','start').map(x=>x.changes.constraints),[
   {horizontal:'start',vertical:'stretch'},{horizontal:'start',vertical:'scale'}
 ]);
});
