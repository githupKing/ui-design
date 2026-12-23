import assert from 'node:assert/strict';
import test from 'node:test';
import {assertDocument,compilePrototypeMorph,motionCurve,motionProgress,fontFamilyCSS,familyAliases,type DesignDocument} from '@design/document';
import {makeNode} from '../src';
import {prototypeBoard} from '../src/prototype-scroll';

function pair(){
 const a=makeNode('frame','page'),b=makeNode('frame','page');
 a.interactions=[{trigger:'click',action:'navigate',targetId:b.id,delay:100,duration:500,transition:'push',direction:'up',motionDelay:50,easing:'custom',bezier:[0,-1,1,2]}];
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'页面',children:[a.id,b.id]}],nodes:{[a.id]:a,[b.id]:b},styles:{}};
 return {doc,a,b};
}
test('curve time is solved in x, validation guards all motion settings and old smart easing is preserved',()=>{
 const {doc,a}=pair();assertDocument(doc);
 const interaction=a.interactions![0];
 assert.equal(motionProgress(motionCurve(interaction),.5),.5);
 assert.ok(motionProgress(motionCurve({easing:'spring'}),.62)>1);
 assert.ok(Math.abs(motionProgress(motionCurve({transition:'smart'}),.25)-.15625)<.000001);
 assert.ok(Math.abs(motionProgress(motionCurve({easing:'linear'}),.307)-.307)<.000001);
 for(const patch of [{motionDelay:-1},{bezier:[0,0,2,1]},{bezier:[0,1]},{direction:'bad'},{easing:'bad'}]){
   const invalid=structuredClone(doc);
   Object.assign(invalid.nodes[a.id].interactions![0],patch);
   assert.throws(()=>assertDocument(invalid));
 }
});
test('large repeated-name motions are matched in order with outgoing text and a scoped preview graph',()=>{
 const {doc,a,b}=pair();
 for(const parent of [a,b])for(let i=0;i<1010;i++){
   const n=makeNode('rect',parent.id,{x:i+(parent===a?0:100),y:0,width:5,height:5});
   n.name='tile';doc.nodes[n.id]=n;parent.children.push(n.id);
 }
 const before=makeNode('text',a.id),after=makeNode('text',b.id);
 before.name=after.name='title';before.text!.content='before';after.text!.content='after';
 doc.nodes[before.id]=before;doc.nodes[after.id]=after;a.children.push(before.id);b.children.push(after.id);
 const original=structuredClone(doc);
 const sample=compilePrototypeMorph(doc,a.id,b.id,true);
 const mid=prototypeBoard(sample(.5),b.id);
 assert.equal(mid.nodes[b.children[1009]].x,1059);
 assert.equal(mid.nodes[after.id].opacity,.5);
 assert.ok(Object.values(mid.nodes).some(n=>n.text?.content==='before'&&n.opacity===.5));
 assert.equal(mid.nodes[a.id],undefined);assert.equal(mid.nodes[before.id],undefined);
 assert.equal(sample(1.25).nodes[b.children[0]].x,125);
 assert.equal(sample(1.25).nodes[after.id].opacity,1);
 assert.deepEqual(doc,original);
});
test('font stacks keep the preferred localized face first and generic names unquoted',()=>{
 assert.equal(fontFamilyCSS('sans-serif'),'sans-serif');
 assert.ok(familyAliases('PingFang SC').includes('苹方'));
 assert.match(fontFamilyCSS('微软雅黑'),/^"微软雅黑", "Microsoft YaHei", "PingFang SC", .*sans-serif$/);
 assert.match(fontFamilyCSS('思源宋体'),/^"思源宋体", .*serif$/);
 assert.equal(fontFamilyCSS('Unknown Brand'),'"Unknown Brand"');
});
