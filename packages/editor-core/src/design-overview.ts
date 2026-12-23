import type {DesignDocument,DevelopmentStatus} from '@design/document';
export interface CanvasViewport {x:number;y:number;zoom:number}
export interface DesignFocus {pageId:string;selection:string[];viewport?:CanvasViewport;panels?:{left:boolean;right:boolean};pagesOpen?:boolean}
/** 0.02%–20,000% keeps huge boards fit-able and small details inspectable. */
export const MIN_ZOOM=0.0002,MAX_ZOOM=200;
export function formatZoom(zoom:number){
 const percent=zoom*100;
 if(percent>=100)return `${Math.round(percent)}%`;
 if(percent>=10)return `${Math.round(percent*10)/10}%`;
 return `${Math.round(percent*100)/100}%`;
}
export function validCanvasViewport(view?:CanvasViewport):CanvasViewport|undefined{
 if(!view||![view.x,view.y,view.zoom].every(Number.isFinite)||view.zoom<MIN_ZOOM||view.zoom>MAX_ZOOM)return;
 return {x:view.x,y:view.y,zoom:view.zoom};
}
export interface DesignBoard {id:string;pageId:string;name:string;ids:string[];width?:number;height?:number;hidden?:boolean;developmentStatus?:DevelopmentStatus}
// Outer containers are design boards. A nested frame remains part of its parent
// board, and loose objects are retained in a separate page canvas preview.
export function designBoards(doc:DesignDocument):DesignBoard[]{
 return doc.pages.flatMap(page=>{
  const boards:DesignBoard[]=[],loose:string[]=[];
  for(const id of page.children){const n=doc.nodes[id];if(!n)continue;
   if(n.type==='frame'||n.type==='group')boards.push({id,pageId:page.id,name:n.name,ids:[id],width:n.width,height:n.height,hidden:!n.visible,developmentStatus:n.developmentStatus});else loose.push(id);
  }
  if(loose.length||!boards.length)boards.push({id:page.id,pageId:page.id,name:boards.length?'自由图层':page.name,ids:loose});
  return boards;
 });
}
export function validDesignFocus(doc:DesignDocument,focus?:DesignFocus):DesignFocus{
 const page=doc.pages.find(p=>p.id===focus?.pageId)||doc.pages[0];
 const belongs=(id:string)=>{let n=doc.nodes[id];const seen=new Set<string>();while(n&&!seen.has(n.id)){if(n.parentId===page.id)return true;seen.add(n.id);n=doc.nodes[n.parentId];}return false;};
 const viewport=page.id===focus?.pageId?validCanvasViewport(focus.viewport):undefined;
 const panels=focus?.panels;
 return {pageId:page.id,selection:(focus?.selection||[]).filter(belongs),...(viewport?{viewport}:{}),...(panels&&typeof panels.left==='boolean'&&typeof panels.right==='boolean'?{panels:{...panels}}:{}),...(typeof focus?.pagesOpen==='boolean'?{pagesOpen:focus.pagesOpen}:{})};
}
