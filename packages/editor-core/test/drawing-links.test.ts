import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDocument,editTextContent,formatTextRange,validTextLink,type DesignDocument,type DesignNode} from '@design/document';
import {mergeText} from '../../document/src/text-merge';
import {DesignerCommands,DocumentStore,makeNode,newId} from '../src';
import {connectorPoints,connectorPort} from '../src/connectors';
import {glyphContours,inkBox,traceInk} from '../src/outline-text';
import {captureTransferredLayers,transferLayers} from '../src/transfer-layers';
import {localMatrix,transformPoint} from '../src/geometry';

function empty():DesignDocument{return {schemaVersion:3,pages:[{id:'p',name:'Page',children:[]}],nodes:{},styles:{}};}
function fixture(){
 const store=new DocumentStore(empty()),cmd=new DesignerCommands(store);
 const a=makeNode('rect','p',{x:20,y:30,width:100,height:60}),b=makeNode('rect','p',{x:350,y:105,width:100,height:60});
 cmd.addMany([a,b]);
 const id=cmd.connect('p',{x:70,y:60},{x:400,y:135},{routing:'elbow',start:{nodeId:a.id,side:'auto'},end:{nodeId:b.id,side:'auto'}});
 const get=()=>store.getSnapshot(),wire=()=>get().nodes[id];
 return {store,cmd,a,b,id,get,wire};
}
function bends(wire:DesignNode){
 const pts=wire.path!.contours[0].anchors.map(p=>transformPoint(localMatrix(wire),p));
 for(let i=1;i<pts.length;i++)assert.ok(pts[i].x===pts[i-1].x||pts[i].y===pts[i-1].y);
 return pts;
}
test('elbows follow resized targets, pin, detach, undo, redo and reopen',()=>{
 const {cmd,get,wire,id,a,b,store}=fixture();
 assert.deepEqual(connectorPoints(wire()),{start:{x:120,y:60},end:{x:350,y:135}});
 assert.equal(connectorPort(get(),a.id,{x:20,y:52})?.side,'left');
 assert.ok(bends(wire()).length>=3);
 cmd.patch([a.id],{x:68,width:120});
 assert.deepEqual(connectorPoints(wire()).start,{x:188,y:60});
 cmd.reconnect(id,'start',{x:128,y:30},{nodeId:a.id,side:'top'});
 assert.deepEqual(connectorPoints(wire()).start,{x:128,y:30});
 cmd.configureConnector(id,{...wire().connector!,routing:'straight'});
 assert.equal(wire().path!.contours[0].anchors.length,2);
 cmd.remove([b.id]);assert.equal(wire().connector!.end,undefined);
 assert.deepEqual(connectorPoints(wire()).end,{x:350,y:135});
 store.undo();assert.equal(wire().connector!.end!.nodeId,b.id);store.redo();
 assertDocument(JSON.parse(JSON.stringify(get())));
 cmd.reconnect(id,'end',{x:234,y:222});
 assert.deepEqual(connectorPoints(wire()).end,{x:234,y:222});
 assert.throws(()=>cmd.reconnect(id,'end',{x:1,y:1},{nodeId:a.id,side:'auto'}));
});
test('automatic route avoids an intervening sibling and straightens after removal',()=>{
 const {cmd,wire,b}=fixture();
 cmd.patch([b.id],{y:30});
 const wall=makeNode('rect','p',{x:178,y:0,width:85,height:130});cmd.add(wall);
 assert.ok(bends(wire()).some(p=>p.y<0||p.y>130));
 cmd.remove([wall.id]);assert.equal(bends(wire()).length,2);
});
test('a tip dragged across clipped boards promotes the wire without moving the other end',()=>{
 const store=new DocumentStore(empty()),cmd=new DesignerCommands(store);
 const board=makeNode('frame','p',{x:100,y:120,width:400,height:300}),other=makeNode('frame','p',{x:700,y:120,width:420,height:300});
 cmd.addMany([board,other]);
 const a=makeNode('rect',board.id,{x:50,y:40,width:80,height:60}),b=makeNode('rect',other.id,{x:40,y:90,width:80,height:60});
 cmd.addMany([a,b]);
 const id=cmd.connect('p',{x:170,y:190},{x:350,y:200},{start:{nodeId:a.id,side:'right'},routing:'elbow'},board.id);
 const line=()=>store.getSnapshot().nodes[id];
 assert.equal(line().parentId,board.id);
 cmd.reconnect(id,'end',{x:780,y:240},{nodeId:b.id,side:'left'});
 assert.equal(line().parentId,'p');assert.deepEqual(connectorPoints(line()),{start:{x:230,y:190},end:{x:740,y:240}});
 assertDocument(store.getSnapshot());
 cmd.geometry([{id:other.id,x:820,y:150}]);
 assert.deepEqual(connectorPoints(line()),{start:{x:230,y:190},end:{x:860,y:270}});
 store.undo();store.undo();
 assert.equal(line().parentId,board.id);assert.equal(line().connector?.end,undefined);
 cmd.reconnect(id,'start',{x:30,y:80});
 assert.equal(line().parentId,'p');assert.deepEqual(connectorPoints(line()),{start:{x:30,y:80},end:{x:350,y:200}});
});
test('duplicate and transfer keep internal bindings but never leak other targets',()=>{
 const {cmd,get,a,b,id}=fixture(),roots=[a.id,b.id,id];
 const copies=cmd.duplicate(roots),copy=get().nodes[copies[2]];
 assert.equal(copy.connector?.start?.nodeId,copies[0]);assert.equal(copy.connector?.end?.nodeId,copies[1]);
 const target=empty(),pasted=transferLayers(target,captureTransferredLayers(get(),roots),{parentId:'p'},newId);
 assert.equal(target.nodes[pasted[2]].connector?.start?.nodeId,pasted[0]);assert.equal(target.nodes[pasted[2]].connector?.end?.nodeId,pasted[1]);
 const single=captureTransferredLayers(get(),[id]);assert.deepEqual(single.document.nodes[id].connector,{routing:'elbow'});
 assertDocument(target);
 const bad=structuredClone(get());bad.nodes[id].connector!.end!.nodeId=id;assert.throws(()=>assertDocument(bad));
});
test('legacy line converts in place maintaining appearance, title and direction',()=>{
 const {cmd,get,store}=fixture(),line=makeNode('line','p',{x:20,y:20,width:200});
 line.name='新用户入口';line.rotation=90;line.paint.strokes=[{color:'#113355FF',visible:true,width:2,endArrow:'triangle'}];cmd.add(line);
 cmd.convertLineToConnector(line.id);
 const n=get().nodes[line.id];assert.equal(n.name,line.name);assert.deepEqual(n.paint.strokes,line.paint.strokes);
 assert.equal(n.connector?.routing,'straight');
 const ends=connectorPoints(n);assert.ok(Math.abs(ends.start.x-ends.end.x)<.001);assert.equal(ends.end.y-ends.start.y,200);
 store.undo();assert.equal(get().nodes[line.id].type,'line');
});
test('text link boundaries are UTF-16 safe, plain typing outside links, concurrent style edits survive',()=>{
 const t=makeNode('text','p').text!,href='https://example.test/帮助?a=1&b=two';
 t.content='甲🚣点击详情';t.runs=formatTextRange(t,3,5,{href});
 const outside=editTextContent(t,'甲🚣点击！详情');
 assert.deepEqual(outside.runs?.filter(r=>r.style.href),t.runs);
 const inside=editTextContent(t,'甲🚣点此击详情');assert.equal(inside.runs?.[0].end,6);
 const other={...t,runs:formatTextRange(t,3,5,{fontWeight:700})};
 const merged=mergeText(t,outside,other);assert.equal(merged.runs?.[0].style.href,href);
 assert.equal(merged.runs?.[0].style.fontWeight,700);assert.equal(merged.runs?.[0].end,5);
 assert.equal(formatTextRange(t,3,5,{href:undefined}).length,0);
 assert.ok(validTextLink(href));
 for(const bad of ['javascript:alert(1)','//site','https://u:p@example.org','https:///test','https://test.org/%xx','https://example.org:96000/','https://example.org/\nabc'])assert.equal(validTextLink(bad),false,bad);
});
test('outlining keeps counters, curves, names and undo restores linked text',()=>{
 const data=new Uint8ClampedArray(14*14*4);
 for(let i=1;i<13;i++)for(let j=1;j<13;j++)if(i<5||i>8||j<5||j>8)data[(i*14+j)*4+3]=255;
 const traced=traceInk(data,14,14,0,0,1);assert.equal(traced.length,2);
 const curves=glyphContours([{command:'moveTo',args:[0,0]},{command:'quadraticCurveTo',args:[4,9,8,0]},{command:'lineTo',args:[4,1]},{command:'closePath',args:[]}],0,10,1,1);
 assert.ok(curves[0].anchors.some(p=>p.outY!==0));
 const {cmd,get,store}=fixture(),t=makeNode('text','p');t.name='自定义说明';
 t.text!.runs=formatTextRange(t.text!,0,2,{href:'https://example.test'});cmd.add(t);
 const before=structuredClone(get().nodes[t.id]);
 cmd.outlineText([{id:t.id,ink:[{color:'#112233FF',contours:traced}]}]);
 assert.equal(get().nodes[t.id].type,'path');assert.equal(get().nodes[t.id].name,t.name);assert.equal(get().nodes[t.id].text,undefined);
 assertDocument(get());store.undo();assert.deepEqual(get().nodes[t.id],before);
 cmd.outlineText([{id:t.id,ink:[{color:'#112233FF',contours:curves},{color:'#226699FF',contours:[inkBox(20,0,10,10)]}]}]);
 assert.equal(get().nodes[t.id].type,'group');assert.equal(get().nodes[t.id].children.length,2);assertDocument(get());
});
