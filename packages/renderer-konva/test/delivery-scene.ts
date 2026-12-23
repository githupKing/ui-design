import {DesignerCommands,DocumentStore,makeNode,defaultLayoutItem,prepareVectorRegions,trimVectorEdges} from '@design/editor-core';
import {assertDocument,pathEdges,type DesignDocument,type Fill} from '@design/document';
import {booleanPath} from '../../editor-core/src/boolean';
import {moveGradient} from '../../editor-core/src/gradient-controls';

export function deliveryScene(){
 const page='page_design',doc:DesignDocument={schemaVersion:3,pages:[{id:page,name:'动态',children:[]}],styles:{},nodes:{}};
 const store=new DocumentStore(doc),c=new DesignerCommands(store,n=>Math.ceil(n.text!.content.length*14/n.width)*24);
 const board=makeNode('frame',page,{width:640,height:540});board.name='探索 · 信息流';board.paint.fill='#F1F3FAFF';c.add(board);
 const card=makeNode('frame',board.id,{x:56,y:46,width:528,height:448});card.name='旅行卡片';card.paint.radius=20;c.add(card);
 const cover=makeNode('rect',card.id,{width:528,height:236});cover.name='暮色';
 const base:Fill={type:'linear',angle:0,center:[.5,.5],radius:.5,visible:true,stops:[{offset:0,color:'#364197FF'},{offset:.6,color:'#BF80C0FF'},{offset:1,color:'#FFD680FF'}]};
 cover.paint.fills=[moveGradient(cover,base,'start',{x:30,y:90}),{...base,type:'radial',radius:.29,center:[.75,.38],
   stops:[{offset:0,color:'#FFDD94FF'},{offset:1,color:'#FFC39500'}]}];
 cover.paint.effects=[{type:'shadow',blur:12,x:0,y:6,color:'#06003822',visible:true}];
 cover.paint.strokes=[{width:2,color:'#FFFFFF44',align:'inside',visible:true}];c.add(cover);
 const mask=makeNode('rect',card.id,{width:528,height:236});mask.name='封面剪裁';c.add(mask);
 const group=c.createMask([cover.id,mask.id]);c.exportSettings([group],[{format:'PNG',scale:1,suffix:''}]);
 const title=makeNode('text',card.id,{x:32,y:264,width:454,height:36});title.name='标题';title.textAutoHeight=false;
 Object.assign(title.text!,{content:'在海岸边，看一场落日',fontWeight:700,fontSize:24,lineHeight:36});c.add(title);
 const avatar=makeNode('ellipse',card.id,{x:32,y:316,width:38,height:38});avatar.name='头像';avatar.paint.fill='#654BD4FF';c.add(avatar);
 const author=makeNode('text',card.id,{x:82,y:324,width:224,height:24});author.name='作者';author.textAutoHeight=false;
 Object.assign(author.text!,{content:'小舟  ·  昨天 18:30',fontSize:14,lineHeight:24,color:'#626983FF'});c.add(author);
 const icon=makeNode('path',card.id,{x:458,y:322,width:22,height:22});icon.name='icon_bookmark';
 const point=(x:number,y:number)=>({x,y,inX:0,inY:0,outX:0,outY:0});
 icon.path={fillRule:'nonzero',contours:[{closed:true,anchors:[point(0,0),point(22,0),point(22,22),point(11,15),point(0,22)]}]};
 icon.paint.strokeWidth=0;icon.paint.fill='#654BD4FF';c.add(icon);
 const button=makeNode('frame',page,{x:694,y:46,width:112,height:40});button.name='收藏按钮';button.paint.fill='#4235CCFF';button.paint.radius=20;c.add(button);
 const label=makeNode('text',button.id,{x:8,y:8,width:96,height:24});label.name='按钮文字';
 Object.assign(label.text!,{content:'收藏游记',fontSize:14,lineHeight:24,color:'#FFFFFFFF',align:'center'});c.add(label);
 c.createComponent([button.id]);
 const inserted=c.placeInstance(button.id,page,{x:460,y:452});
 const col=makeNode('frame',page,{x:694,y:142,width:172,height:120});col.name='说明栏';col.paint.radius=14;
 Object.assign(col.layout!,{mode:'vertical',padding:[16,16,16,16],heightMode:'hug'});c.add(col);
 const hint=makeNode('text',col.id,{width:140,height:24});hint.name='说明';hint.layoutItem={...defaultLayoutItem(),widthMode:'fill'};
 Object.assign(hint.text!,{content:'沿着海岸线，走到灯塔下。',fontSize:14,lineHeight:24});c.add(hint);
 const network=makeNode('path',page,{x:694,y:300,width:100,height:100});network.paint.strokeWidth=0;
 const shape=prepareVectorRegions({fillRule:'nonzero',contours:[
   {closed:true,anchors:[point(0,0),point(100,0),point(100,100),point(0,100)]},
   {closed:false,anchors:[point(50,0),point(50,100)]}]},[{type:'solid',color:'#E7A561FF',visible:true}]);
 network.path=trimVectorEdges(shape,[pathEdges(shape).find(e=>e.from.x===100&&e.to.x===100)!.from.edgeId!])!;
 c.add(network);
 const ellipse=makeNode('ellipse',page,{x:694,y:300,width:100,height:100});c.add(ellipse);
 const ids=[network.id,ellipse.id],combo=c.replaceWithPath(ids,booleanPath(store.getSnapshot(),ids,'intersect'),'intersect');
 assertDocument(store.getSnapshot());
 return {store,c,board,card,group,cover,title,avatar,icon,inserted,combo};
}
