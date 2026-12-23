import Konva from 'konva';
import {transformPoint,unionBounds,type Point} from '@design/editor-core';
import {arrangementHandles,arrangementBoxes,type ArrangementHandle,type ArrangementUpdate,type SmartArrangement} from '../../editor-core/src/smart-arrangement';

/** Screen-sized controls and feedback only; excluded from the exported scene layer. */
export function createSmartArrangementFeedback(container:HTMLElement,stage:Konva.Stage,overlay:Konva.Layer){
  const layer=new Konva.Group({listening:false});overlay.add(layer);
  const status=document.createElement('div');status.setAttribute('role','status');status.setAttribute('data-smart-arrangement','');status.hidden=true;
  Object.assign(status.style,{position:'absolute',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)',pointerEvents:'none'});container.append(status);
  let handles:ArrangementHandle[]=[],current:SmartArrangement|undefined,lastKey='',lastUpdates:ArrangementUpdate[]=[];
  const color='#e3509c';
  function draw(plan?:SmartArrangement,updates:ArrangementUpdate[]=[],highlight?:ArrangementHandle,swapping=false){
    const key=JSON.stringify([highlight,swapping,stage.scaleX(),stage.x(),stage.y(),stage.width(),stage.height()]);
    if(current===plan&&lastKey===key&&(lastUpdates===updates||!lastUpdates.length&&!updates.length))return;
    lastKey=key;lastUpdates=updates;
    current=plan;handles=[];layer.destroyChildren();status.hidden=!plan;
    if(!plan){overlay.batchDraw();return;}
    const scale=stage.scaleX(),boxes=arrangementBoxes(plan,updates),box=(id:string)=>boxes[id];
    const toWorld=(p:Point)=>transformPoint(plan.matrix,p);
    const visible=(p:Point)=>{const world=toWorld(p),x=stage.x()+world.x*scale,y=stage.y()+world.y*scale;return x>=0&&y>=0&&x<=stage.width()&&y<=stage.height();};
    const line=(a:Point,b:Point,width=2)=>{const from=toWorld(a),to=toWorld(b);layer.add(new Konva.Line({points:[from.x,from.y,to.x,to.y],stroke:color,strokeWidth:width/scale,lineCap:'round'}));};
    for(const handle of arrangementHandles(plan,updates)){
      if(!visible(handle.point))continue;
      const b=box(handle.kind==='swap'?handle.id:handle.before);
      if(Math.min(b.width,b.height)*scale<14)continue;
      handles.push(handle);const p=toWorld(handle.point);
      const active=highlight?.kind===handle.kind&&(handle.kind==='gap'?highlight.kind==='gap'&&highlight.before===handle.before&&highlight.after===handle.after&&highlight.axis===handle.axis:highlight.kind==='swap'&&highlight.id===handle.id);
      if(handle.kind==='swap'){
        layer.add(new Konva.Circle({x:p.x,y:p.y,radius:(active?5:3.5)/scale,stroke:color,strokeWidth:1.5/scale,fill:active?color:'#fff',opacity:swapping&&!active ? .9 : 1}));
      }else{
        const vertical=handle.axis==='x',d=5/scale;
        line({x:handle.point.x+(vertical?0:-d),y:handle.point.y+(vertical?-d:0)},{x:handle.point.x+(vertical?0:d),y:handle.point.y+(vertical?d:0)},active?3:2);
        if(active){
          const a=unionBounds((handle.beforeIds||[handle.before]).map(box)),b=unionBounds((handle.afterIds||[handle.after]).map(box)),from=vertical?{x:a.x+a.width,y:handle.point.y}:{x:handle.point.x,y:a.y+a.height},to=vertical?{x:b.x,y:handle.point.y}:{x:handle.point.x,y:b.y};line(from,to,1);
          for(const end of [from,to])line({x:end.x+(vertical?0:-3/scale),y:end.y+(vertical?-3/scale:0)},{x:end.x+(vertical?0:3/scale),y:end.y+(vertical?3/scale:0)},1);
          const label=new Konva.Text({x:p.x,y:p.y-25/scale,text:String(Math.round(handle.value*100)/100),fontSize:11/scale,padding:4/scale,fill:'#fff'});
          label.x(label.x()-label.width()/2);layer.add(new Konva.Rect({x:label.x(),y:label.y(),width:label.width(),height:label.height(),fill:color,cornerRadius:3/scale}),label);
        }
      }
    }
    const highlighted=highlight?.kind==='gap'?handles.find(h=>h.kind==='gap'&&h.axis===highlight.axis&&h.before===highlight.before&&h.after===highlight.after):undefined;
    const gap=highlighted?.kind==='gap'?highlighted.value:highlight?.kind==='gap'?highlight.value:0;
    status.textContent=highlight?.kind==='gap'?`智能排列 · ${highlight.axis==='x'?'水平':'垂直'}间距 ${Math.round(gap*100)/100} px`
      :swapping?'智能排列 · 交换位置预览 · Esc 取消':`智能排列 · ${plan.ids.length} 个图层 · 拖动间距控制柄调整间距，拖动中心圆点交换位置`;
    overlay.batchDraw();
  }
  function hit(point:Point){
    if(!current)return;
    let best:ArrangementHandle|undefined,distance=Infinity;
    for(const h of handles){const p=transformPoint(current.matrix,h.point),d=Math.hypot(p.x-point.x,p.y-point.y)*stage.scaleX();if(d<(h.kind==='swap'?7:8)&&d<distance){distance=d;best=h;}}
    return best;
  }
  return {draw,hit,clear:()=>draw(),destroy(){layer.destroy();status.remove();}};
}
