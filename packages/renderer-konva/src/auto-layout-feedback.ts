import Konva from 'konva';
import {transformPoint,type Point} from '@design/editor-core';
import type {LayoutControl,LayoutControlPlan} from '../../editor-core/src/auto-layout-controls';
export function createAutoLayoutFeedback(container:HTMLElement,stage:Konva.Stage,overlay:Konva.Layer){
  const layer=new Konva.Group({listening:false});overlay.add(layer);let current:LayoutControlPlan|undefined;
  const status=document.createElement('div');status.setAttribute('role','status');status.dataset.layoutControls='';status.hidden=true;
  Object.assign(status.style,{position:'absolute',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)',pointerEvents:'none'});container.append(status);
  function draw(plan?:LayoutControlPlan,active?:LayoutControl,value?:number){
    current=plan;layer.destroyChildren();status.hidden=!plan;if(!plan){overlay.batchDraw();return;}
    const s=stage.scaleX();
    for(const h of plan.controls){
      const p=transformPoint(plan.matrix,h.point),d=5/s,vertical=h.axis==='x',a=transformPoint(plan.matrix,{x:h.point.x+(vertical?0:-d),y:h.point.y+(vertical?-d:0)}),b=transformPoint(plan.matrix,{x:h.point.x+(vertical?0:d),y:h.point.y+(vertical?d:0)});
      const x=stage.x()+p.x*s,y=stage.y()+p.y*s;if(x<4||y<4||x>stage.width()-4||y>stage.height()-4)continue;
      layer.add(new Konva.Line({points:[a.x,a.y,b.x,b.y],stroke:active===h?'#c6461b':'#ec7749',strokeWidth:(active===h?4:2)/s,lineCap:'round'}));
      if(active===h){const text=new Konva.Text({x:p.x,y:p.y-28/s,text:String(value??h.value),fontSize:11/s,padding:4/s,fill:'#fff'});text.x(text.x()-text.width()/2);layer.add(new Konva.Rect({x:text.x(),y:text.y(),width:text.width(),height:text.height(),fill:'#d76134',cornerRadius:3/s}),text);}
    }
    status.textContent=active?`自动布局 · ${active.kind==='gap'?'间距':active.kind==='lineGap'?'换行间距':['上边距','右边距','下边距','左边距'][active.side!]} ${value??active.value} px · Esc 取消`:'自动布局 · 拖动橙色控制柄调整间距和内边距；Option 同步对边，Shift 同步四边';overlay.batchDraw();
  }
  function hit(p:Point){if(!current)return;return current.controls.find(h=>{const w=transformPoint(current!.matrix,h.point);return Math.hypot(w.x-p.x,w.y-p.y)*stage.scaleX()<8;});}
  return {draw,hit,clear:()=>draw(),destroy(){layer.destroy();status.remove();}};
}
