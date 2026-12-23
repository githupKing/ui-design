import {validCanvasViewport,type CanvasViewport} from './design-overview';
type Size={clientWidth:number;clientHeight:number};
type Remote={viewX?:number;viewY?:number;zoom?:number};
/** Screen translations differ between participants. Only exchange the world-space centre. */
export function shareView(view:CanvasViewport,area:Size):Remote{
 const viewX=(area.clientWidth/2-view.x)/view.zoom,viewY=(area.clientHeight/2-view.y)/view.zoom;
 return Math.abs(viewX)<=1e8&&Math.abs(viewY)<=1e8&&validCanvasViewport(view)?{viewX,viewY,zoom:view.zoom}:{};
}
export function followView({viewX,viewY,zoom}:Remote,area:Size){
 if(!zoom||viewX===undefined||viewY===undefined||Math.abs(viewX)>1e8||Math.abs(viewY)>1e8)return;
 return validCanvasViewport({x:area.clientWidth/2-viewX*zoom,y:area.clientHeight/2-viewY*zoom,zoom});
}
