import Konva from 'konva';
import type {MoveSnapResult} from '../../editor-core/src/smart-spacing';

export function createSnapFeedback(container:HTMLElement,stage:Konva.Stage,group:Konva.Group){
 const status=document.createElement('span');status.setAttribute('role','status');status.setAttribute('data-spacing-feedback','');
 Object.assign(status.style,{position:'absolute',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)',pointerEvents:'none'});container.append(status);
 function clear(){group.destroyChildren();status.textContent='';}
 function draw(result:MoveSnapResult){
  clear();const scale=stage.scaleX(),left=-stage.x()/scale,top=-stage.y()/scale;
  for(const {axis,value}of result.alignments)group.add(new Konva.Line({points:axis==='x'?[value,top,value,top+stage.height()/scale]:[left,value,left+stage.width()/scale,value],stroke:'#f2639b',strokeWidth:1/scale,dash:[4/scale,4/scale]}));
  for(const [i,m]of result.gaps.entries()){
   const {from:a,to:b}=m,cap=4/scale,color='#ef5b43';
   group.add(new Konva.Line({points:[a.x,a.y,b.x,b.y],stroke:color,strokeWidth:1/scale}));
   for(const p of [a,b])group.add(new Konva.Line({points:m.axis==='x'?[p.x,p.y-cap,p.x,p.y+cap]:[p.x-cap,p.y,p.x+cap,p.y],stroke:color,strokeWidth:1/scale}));
   const label=Number(m.distance.toFixed(2))+'',width=Math.max(24,label.length*7+12)/scale,height=18/scale;
   const cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,offset=m.distance*scale<32&&i%2?40:23;
   const x=m.axis==='x'?cx-width/2:cx+7/scale,y=m.axis==='x'?cy-offset/scale:cy-height/2;
   group.add(new Konva.Rect({x,y,width,height,cornerRadius:3/scale,fill:color}));
   group.add(new Konva.Text({x,y:y+3/scale,width,height,text:label,align:'center',fontSize:11/scale,fill:'#fff'}));
  }
  if(result.gaps.length)status.textContent='等间距：'+result.gaps.map(m=>(m.axis==='x'?'水平 ':'垂直 ')+Number(m.distance.toFixed(2))+' px').join('，');
 }
 return {clear,draw,destroy(){clear();status.remove();}};
}
