import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,type DesignDocument} from '@design/document';
import {DesignerCommands,DocumentStore,makeNode,resolveLayout,defaultLayoutItem} from '../src';
import {autoLayoutControls,layoutControlValue,autoLayoutPreview} from '../src/auto-layout-controls';
import {autoLayoutParent,nudgeLayout,textSizingPatch} from '../src/layout-editing';
function fixture():DesignDocument{
 const f={...makeNode('frame','page',{width:400,height:200}),id:'frame',children:['a','absolute','b']};f.layout={...f.layout!,mode:'horizontal',padding:[20,20,20,20],gap:10};
 const d:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'Page',children:[f.id]}],nodes:{frame:f},styles:{}};
 for(const [i,id]of f.children.entries())d.nodes[id]={...makeNode('rect',f.id,{x:10+i*50,y:10,width:40,height:30}),id};
 d.nodes.absolute.layoutItem={...defaultLayoutItem(),position:'absolute'};resolveLayout(d);return d;
}
test('absolute child retains coordinates, does not consume flow space, and can return to flow with one undo',()=>{
 const d=fixture();assert.equal(d.nodes.b.x,70);assert.equal(d.nodes.absolute.x,60);assert.equal(autoLayoutParent(d,'absolute'),undefined);
 const s=new DocumentStore(d),c=new DesignerCommands(s);c.patch(['absolute'],{layoutItem:{...defaultLayoutItem(),position:'flow'}});assert.equal(s.getSnapshot().nodes.b.x,120);s.undo();assert.deepEqual(s.getSnapshot(),d);
});
test('absolute constraints follow auto-layout frame resizing; flow positions remain layout controlled',()=>{
 const d=fixture();d.nodes.absolute.constraints={horizontal:'end',vertical:'stretch'};const s=new DocumentStore(d),c=new DesignerCommands(s);c.patch(['frame'],{width:500,height:260});const n=s.getSnapshot().nodes;
 assert.equal(n.absolute.x,160);assert.equal(n.absolute.height,90);assert.equal(n.b.x,70);c.nudge(['absolute'],3,4);assert.equal(s.getSnapshot().nodes.absolute.x,163);
});
test('flow order nudges preserve absolute and hidden slots',()=>{const d=fixture();nudgeLayout(d,d.nodes.frame,['a'],1,0);assert.deepEqual(d.nodes.frame.children,['b','absolute','a']);});
test('absolute content cannot increase a hugging frame or trigger fill dependency cycles',()=>{const d=fixture();d.nodes.frame.layout!.widthMode='hug';d.nodes.absolute.width=10000;d.nodes.absolute.layoutItem!.widthMode='fill';resolveLayout(d);assert.equal(d.nodes.frame.width,130);});
test('auto width uses intrinsic width before height and manual resizing changes sizing modes',()=>{
 const d=fixture(),text={...makeNode('text','frame'),id:'text',textAutoWidth:true,textAutoHeight:true};text.text!.content='测试文字';d.nodes.text=text;d.nodes.frame.children.push('text');
 const s=new DocumentStore(d),c=new DesignerCommands(s,n=>n.width<100?60:30,()=>120);c.patch(['text'],{text:text.text});assert.equal(s.getSnapshot().nodes.text.width,120);assert.equal(s.getSnapshot().nodes.text.height,30);
 c.patch(['text'],{width:80});assert.equal(s.getSnapshot().nodes.text.textAutoWidth,false);assert.equal(s.getSnapshot().nodes.text.textAutoHeight,true);assert.equal(s.getSnapshot().nodes.text.height,60);
 c.patch(['text'],{height:40});assert.equal(s.getSnapshot().nodes.text.textAutoHeight,false);assert.equal(s.getSnapshot().nodes.text.height,40);
});
test('intrinsic sizing rejects conflicting flow fill atomically',()=>{const d=fixture(),text={...makeNode('text','frame'),id:'text',textAutoWidth:true};text.layoutItem={...defaultLayoutItem(),widthMode:'fill'};d.nodes.text=text;d.nodes.frame.children.push('text');assert.throws(()=>resolveLayout(d,()=>30,new Map(),()=>120),/自动宽度/);});
test('layout controls omit absolute and distributed gaps and map rotated containers',()=>{const d=fixture();d.nodes.frame.rotation=30;d.nodes.frame.flipX=true;const p=autoLayoutControls(d,['frame'])!;assert.equal(p.controls.filter(c=>c.kind==='padding').length,4);assert.equal(p.controls.filter(c=>c.kind==='gap').length,1);assert.ok(p.matrix[0]<0);d.nodes.frame.layout!.justify='space-between';assert.equal(autoLayoutControls(d,['frame'])!.controls.length,4);assert.equal(autoLayoutControls(d,['a']),undefined);d.nodes.frame.locked=true;assert.equal(autoLayoutControls(d,['frame']),undefined);});
test('padding controls change one, opposite, or all sides with clamped values and immutable preview',()=>{const d=fixture(),before=structuredClone(d),plan=autoLayoutControls(d,['frame'])!,right=plan.controls[1];assert.deepEqual(layoutControlValue(plan,right,5).padding,[20,15,20,20]);assert.deepEqual(layoutControlValue(plan,right,5,{alt:true}).padding,[20,15,20,15]);assert.deepEqual(layoutControlValue(plan,right,5,{shift:true}).padding,[15,15,15,15]);assert.equal(layoutControlValue(plan,right,100).padding[1],0);const next=layoutControlValue(plan,plan.controls[4],20);assert.equal(autoLayoutPreview(d,'frame',next)!.b.x,90);assert.equal(autoLayoutPreview(d,'frame',next,2),undefined);assert.deepEqual(d,before);});
test('new text and layout schema fields validate and reject malformed values',()=>{const d=fixture(),n={...makeNode('text','frame'),id:'text',textAutoWidth:true};n.text!.paragraphSpacing=18;n.text!.align='justify';d.nodes.text=n;d.nodes.frame.children.push('text');assertDocument(d);for(const invalid of [-1,10001,Infinity]){const v=structuredClone(d);v.nodes.text.text!.paragraphSpacing=invalid;assert.throws(()=>assertDocument(v));}const v=structuredClone(d);v.nodes.a.textAutoWidth=true;assert.throws(()=>assertDocument(v));});

test('nested text reflows on width changes, hugs its content, and keeps a pinned badge with one undo',()=>{
 const d=fixture(),parent=d.nodes.frame,card=makeNode('frame','frame',{width:200,height:100});
 parent.layout!.align='stretch';card.layout={...card.layout!,mode:'vertical',heightMode:'hug',padding:[10,10,10,10]};
 const label=makeNode('text',card.id,{width:40,height:20}),badge=d.nodes.absolute;
 label.textAutoWidth=true;label.text!.content='abcd';badge.parentId=card.id;badge.constraints={horizontal:'end',vertical:'end'};badge.x=175;badge.y=75;badge.width=20;badge.height=20;
 card.children=[label.id,badge.id];parent.children=['a',card.id,'b'];d.nodes[card.id]=card;d.nodes[label.id]=label;
 const store=new DocumentStore(d),c=new DesignerCommands(store,n=>Math.ceil(n.text!.content.length*10/Math.max(1,n.width))*20,n=>n.text!.content.length*10);
 const node=(id:string)=>store.getSnapshot().nodes[id];
 c.setFlowSizing(card.id,'width','fill');c.setFlowSizing(label.id,'width','fill');
 assert.equal(node(card.id).width,260);assert.equal(node(label.id).width,240);
 c.patch([label.id],{text:{...label.text!,content:'长'.repeat(60)}});
 assert.equal(node(card.id).height,80);assert.equal(node(badge.id).y,55);const before=store.getSnapshot();
 c.patch(['frame'],{width:300});
 assert.equal(node(card.id).width,160);assert.equal(node(label.id).width,140);assert.equal(node(card.id).height,120);
 assert.deepEqual([node(badge.id).x,node(badge.id).y],[135,95]);assert.equal(node('a').width,40);
 store.undo();assert.deepEqual(store.getSnapshot(),before);store.redo();
 c.setFlowSizing(label.id,'width','fixed');c.patch(['frame'],{width:400});assert.equal(node(label.id).width,140);
 c.setFlowSizing(label.id,'width','hug');assert.equal(node(label.id).width,600);assertDocument(store.getSnapshot());
});
test('explicit fill freezes a hugging parent axis atomically without changing its other axis',()=>{
 const d=fixture();d.nodes.frame.layout!.widthMode='hug';resolveLayout(d);const store=new DocumentStore(d),c=new DesignerCommands(store);
 c.setFlowSizing('a','width','fill');assert.equal(store.getSnapshot().nodes.frame.layout!.widthMode,'fixed');
 assert.equal(store.getSnapshot().nodes.frame.width,d.nodes.frame.width);
 store.undo();assert.deepEqual(store.getSnapshot(),d);
});

test('text toolbar and layout modes release conflicting fill axes and size bindings in one edit',()=>{
 const d=fixture(),label=makeNode('text','frame',{width:80,height:30});label.textAutoWidth=false;label.textAutoHeight=false;
 d.nodes[label.id]=label;d.nodes.frame.children.push(label.id);
 const store=new DocumentStore(d),c=new DesignerCommands(store,()=>20,()=>55);
 const read=()=>store.getSnapshot().nodes[label.id];
 c.setVariableCollection('theme',{name:'尺寸',modes:['默认'],mode:'默认'});
 c.setVariable('size',{name:'尺寸',type:'number',collectionId:'theme',values:{'默认':40}});
 c.bindVariable([label.id],'width','size');c.bindVariable([label.id],'height','size');
 const before=store.getSnapshot();
 c.setFlowSizing(label.id,'width','hug');assert.equal(read().width,55);assert.equal(read().variableBindings,undefined);
 store.undo();assert.deepEqual(store.getSnapshot(),before);
 c.setFlowSizing(label.id,'width','fill');assert.deepEqual(read().variableBindings,{height:'size'});
 c.setFlowSizing(label.id,'height','fill');const filled=store.getSnapshot();
 c.patch([label.id],textSizingPatch(read(),'width'));
 assert.equal(read().width,55);assert.equal(read().height,20);assert.equal(read().layoutItem!.widthMode,'fixed');
 store.undo();assert.deepEqual(store.getSnapshot(),filled);
});
