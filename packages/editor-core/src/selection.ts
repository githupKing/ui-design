import {ellipseArcContains} from '@design/document';
import type {DesignDocument} from '@design/document';
import {invert,isDescendant,isLocked,topLevelSelection,transformPoint,worldMatrix,type Point} from './geometry';

/** Range selection follows displayed rows, so collapsed and filtered children stay excluded. */
export function selectLayerRows(rows:readonly {id:string}[],id:string,current:string[],anchor:string|undefined,modifiers:{shiftKey:boolean;metaKey:boolean;ctrlKey:boolean}){
  const visible=rows.map(row=>row.id),at=visible.indexOf(id),toggle=modifiers.metaKey||modifiers.ctrlKey;
  if(at<0)return {selection:current,anchor};
  const start=anchor&&current.includes(anchor)&&visible.includes(anchor)?anchor:[...current].reverse().find(key=>visible.includes(key));
  if(modifiers.shiftKey&&start){
    const from=visible.indexOf(start),range=visible.slice(Math.min(from,at),Math.max(from,at)+1);
    return {selection:toggle?[...new Set([...current,...range])]:range,anchor:start};
  }
  return {selection:toggle?(current.includes(id)?current.filter(key=>key!==id):[...current,id]):[id],anchor:id};
}

export function childSelection(doc:DesignDocument,selection:string[]):string[]{
  return childTargets(doc,selection).children;
}

/** One explicit level only. Never apply paint to a group's descendants implicitly. */
export function childTargets(doc:DesignDocument,selection:string[]){
  const children:string[]=[],texts:string[]=[],backgrounds:string[]=[];
  let skipped=0;
  for(const root of topLevelSelection(doc,selection)){
    const node=doc.nodes[root];
    if(!node.children.length)continue;
    if(isLocked(doc,root)||!node.visible||layerAncestors(doc,root).some(id=>!doc.nodes[id].visible)){
      skipped+=node.children.length;
      continue;
    }
    // A hidden or locked backdrop must not make the next (foreground) shape a background.
    const backdrop=node.children.find(id=>{
      const n=doc.nodes[id];
      return ['rect','ellipse','path','frame'].includes(n.type)&&!n.assetId&&n.ellipseArc?.mode!=='arc';
    });
    for(let i=node.children.length-1;i>=0;i--){
      const id=node.children[i],n=doc.nodes[id];
      if(n.locked||!n.visible){skipped++;continue;}
      children.push(id);
      if(n.text)texts.push(id);
      if(id===backdrop)backgrounds.push(id);
    }
  }
  return {children,texts,backgrounds,skipped};
}
/** Children are stored back to front; Tab follows the visible layer tree. */
export function siblingSelection(doc:DesignDocument,selection:string[],backward=false):string[]{
  const id=selection.at(-1),parent=id&&doc.nodes[id]?.parentId;
  if(!id||!parent)return selection;
  const siblings=doc.nodes[parent]?.children??doc.pages.find(page=>page.id===parent)?.children;
  if(!siblings||layerAncestors(doc,id).some(key=>!doc.nodes[key].visible||doc.nodes[key].locked))return selection;
  const at=siblings.indexOf(id);
  if(at<0)return selection;
  for(let step=1;step<siblings.length;step++){
    const next=siblings[(at+(backward?step:-step)+siblings.length)%siblings.length];
    if(doc.nodes[next]?.visible&&!isLocked(doc,next))return [next];
  }
  return selection;
}
export function parentSelection(doc:DesignDocument,selection:string[]):string[]{
  return topLevelSelection(doc,selection.flatMap(id=>{const parent=doc.nodes[id]?.parentId;return parent&&doc.nodes[parent]?[parent]:[];}));
}

export function layerAncestors(doc:DesignDocument,id:string):string[]{
  const result:string[]=[];let parent=doc.nodes[id]?.parentId;
  while(parent&&doc.nodes[parent]){result.unshift(parent);parent=doc.nodes[parent].parentId;}
  return result;
}
const boundary=(doc:DesignDocument,id:string)=>doc.nodes[id].type==='group'||!!doc.nodes[id].component||!!doc.nodes[id].instance;
const contains=(doc:DesignDocument,parent:string,id:string)=>parent===id||isDescendant(doc,id,parent);

/** Preserve the selected container for dragging; clicks on siblings stay in its editing scope. */
export function selectionTarget(doc:DesignDocument,id:string,selection:string[],deep=false):string{
  return chooseSelectionTarget(doc,id,selection,deep,boundary);
}
export const isPageFrame=(doc:DesignDocument,id:string)=>doc.nodes[id]?.type==='frame'&&doc.pages.some(p=>p.id===doc.nodes[id].parentId);
/** Page artboards are picked by their title; their bodies remain a surface for editing children. */
export function canvasSelectionTarget(doc:DesignDocument,id:string,selection:string[],deep=false):string|undefined{
  if(isPageFrame(doc,id))return;
  return chooseSelectionTarget(doc,id,selection.filter(key=>!isPageFrame(doc,key)),deep,(d,key)=>!isPageFrame(d,key)&&(d.nodes[key].type==='frame'||boundary(d,key)));
}
function chooseSelectionTarget(doc:DesignDocument,id:string,selection:string[],deep:boolean,boundary:(doc:DesignDocument,id:string)=>boolean):string{
  if(deep)return id;
  const chain=[...layerAncestors(doc,id),id],selected=selection.find(key=>contains(doc,key,id)&&(key===id||boundary(doc,key)));
  if(selected)return selected;
  const scope=selection.length?layerAncestors(doc,selection[0]).reverse().find(key=>boundary(doc,key)&&contains(doc,key,id)&&selection.every(other=>contains(doc,key,other))):undefined;
  return chain.slice(scope?chain.indexOf(scope)+1:0).find(key=>boundary(doc,key))||id;
}

export function drillSelectionTarget(doc:DesignDocument,id:string,selection:string[]):string{
  const chain=[...layerAncestors(doc,id),id],current=selection.length===1?chain.indexOf(selection[0]):-1;
  return chain.slice(current+1).find(key=>boundary(doc,key)||(doc.nodes[key].type==='frame'&&!isPageFrame(doc,key)))||id;
}

/** Front-to-back candidates, including containers and locked layers, respecting visibility and clips. */
export function layersAtPoint(doc:DesignDocument,pageId:string,point:Point,tolerance=3):string[]{
  const result:string[]=[];
  const visit=(id:string)=>{
    const n=doc.nodes[id];if(!n?.visible)return;
    const p=transformPoint(invert(worldMatrix(doc,id)),point);
    const inside=p.x>=0&&p.x<=n.width&&p.y>=0&&p.y<=n.height;
    if(n.type==='frame'&&n.clipContent&&!inside)return;
    [...n.children].reverse().forEach(visit);
    if(n.ellipseArc&&!ellipseArcContains(n.width,n.height,n.ellipseArc,p,tolerance+n.paint.strokeWidth/2))return;
    const pad=n.type==='line'||n.type==='path'?tolerance:0;
    if(p.x>=-pad&&p.x<=n.width+pad&&p.y>=-pad&&p.y<=n.height+pad)result.push(id);
  };
  [...(doc.pages.find(p=>p.id===pageId)?.children||[])].reverse().forEach(visit);
  return result;
}
