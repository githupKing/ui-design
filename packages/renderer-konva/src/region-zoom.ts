import {MIN_ZOOM,MAX_ZOOM,type CanvasViewport} from '../../editor-core/src/design-overview';

type Point={x:number;y:number};
type Area={width:number;height:number};

/** Only explicit "zoom to selection" may magnify a tiny icon to the full viewport. */
export function fitZoom(area:Area,box:Area,detail:boolean,prototype=false){
 const max=detail&&!prototype&&(box.width>0||box.height>0)?MAX_ZOOM:1.5;
 return Math.max(MIN_ZOOM,Math.min(max,(area.width-(prototype?24:100))/Math.max(box.width,1),
   (area.height-(prototype?24:120))/Math.max(box.height,1)));
}

/** Drag coordinates are in viewport pixels. A click (also Option-click) pins the pointer. */
export function regionView(view:CanvasViewport,area:Area,a:Point,b:Point,out:boolean):CanvasViewport{
 const w=Math.abs(a.x-b.x),h=Math.abs(a.y-b.y);
 const box=!out&&Math.max(w,h)>=5;
 const factor=box?Math.max(1,Math.min(area.width/Math.max(1,w),area.height/Math.max(1,h))):out?.5:2;
 const zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,view.zoom*factor));
 const origin=box?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a;
 const center=box?{x:area.width/2,y:area.height/2}:a;
 return {x:center.x-(origin.x-view.x)*zoom/view.zoom,y:center.y-(origin.y-view.y)*zoom/view.zoom,zoom};
}

export function createRegionZoom(container:HTMLDivElement,read:()=>CanvasViewport,apply:(view:CanvasViewport)=>void){
 // Keep the transient gesture above Konva so handles and double-clicks don't edit the selection.
 const surface=document.createElement('div'),rect=document.createElement('div');
 surface.setAttribute('aria-label','局部缩放');
 surface.style.cssText='position:absolute;inset:0;z-index:4;overflow:hidden;touch-action:none;user-select:none;';
 rect.style.cssText='position:absolute;display:none;pointer-events:none;border:1px solid #316bff;background:#316bff1f;box-sizing:border-box';
 surface.append(rect);
 let pointer:number|undefined,start:Point|undefined,held=false;
 function clear(){
   if(pointer!==undefined&&surface.hasPointerCapture(pointer))surface.releasePointerCapture(pointer);
   pointer=undefined;start=undefined;rect.style.display='none';
 }
 function cancel(){held=false;clear();surface.remove();}
 function point(e:PointerEvent){
   const r=surface.getBoundingClientRect();
   return {x:Math.min(r.width,Math.max(0,e.clientX-r.left)),y:Math.min(r.height,Math.max(0,e.clientY-r.top))};
 }
 const cursor=(alt:boolean)=>{surface.style.cursor=alt?'zoom-out':'zoom-in';};
 surface.onpointerdown=e=>{
   e.stopPropagation();if(e.button!==0||pointer!==undefined)return;
   e.preventDefault();start=point(e);pointer=e.pointerId;surface.setPointerCapture(pointer);
 };
 surface.onpointermove=e=>{
   e.stopPropagation();cursor(e.altKey);
   if(!start||pointer!==e.pointerId)return;
   const end=point(e);
   Object.assign(rect.style,{display:e.altKey?'none':'block',left:Math.min(start.x,end.x)+'px',top:Math.min(start.y,end.y)+'px',
     width:Math.abs(start.x-end.x)+'px',height:Math.abs(start.y-end.y)+'px'});
 };
 surface.onpointerup=e=>{
   e.stopPropagation();if(!start||pointer!==e.pointerId)return;
   const next=regionView(read(),{width:surface.clientWidth,height:surface.clientHeight},start,point(e),e.altKey);
   clear();apply(next);if(!held)cancel();
 };
 surface.onpointercancel=cancel;
 surface.onlostpointercapture=()=>{if(pointer!==undefined)cancel();};
 surface.ondblclick=e=>e.stopPropagation();
 surface.onwheel=e=>{e.preventDefault();e.stopPropagation();};
 return {cancel,key(e:KeyboardEvent){
   if((held||pointer!==undefined)&&e.key==='Escape'){cancel();e.preventDefault();e.stopImmediatePropagation();return true;}
   if(held&&e.key==='Alt')cursor(true);
   if((e.code!=='KeyZ'&&e.key.toLowerCase()!=='z')||e.metaKey||e.ctrlKey||e.shiftKey)return false;
   e.preventDefault();held=true;cursor(e.altKey);if(!surface.isConnected)container.append(surface);return true;
 },up(e:KeyboardEvent){
   if(e.key==='Alt')cursor(false);
   if(e.code==='KeyZ'||e.key.toLowerCase()==='z'){held=false;if(pointer===undefined)cancel();}
 }};
}
