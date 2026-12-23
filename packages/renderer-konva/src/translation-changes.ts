import type {DesignDocument} from '@design/document';
import {pageRoot} from './viewport-plan';

function sharedContext(before:DesignDocument,after:DesignDocument){
 return before!==after&&before.schemaVersion===after.schemaVersion&&
  JSON.stringify(before.pages)===JSON.stringify(after.pages)&&
  JSON.stringify(before.styles)===JSON.stringify(after.styles)&&
  JSON.stringify(before.variables)===JSON.stringify(after.variables);
}
function samplesBackdrop(doc:DesignDocument){
 return Object.values(doc.nodes).some(n=>n.paint.effects?.some(e=>e.visible&&(e.type==='backgroundBlur'||e.type==='glass')));
}

function isolatedLeaf(before:DesignDocument,after:DesignDocument,id:string){
 const a=before.nodes[id],b=after.nodes[id];
 if(!a||!b||!a.visible||!b.visible||a.parentId!==b.parentId||a.type!==b.type||
    a.children.length||b.children.length||a.type==='frame'||a.type==='group'||!after.nodes[b.parentId])return false;
 for(let p=after.nodes[b.parentId];p;p=after.nodes[p.parentId]){
   if(p.mask||p.opacity<1||p.blendMode&&p.blendMode!=='pass-through'||p.paint.effects?.some(e=>e.visible)||p.prototypeWidget)return false;
 }
 return true;
}

/** A null entry invalidates the whole root. Never patch through a changed parent,
 * mask or compositing group, even if a second change on this board is eligible. */
export function repaintPlan(before:DesignDocument,after:DesignDocument){
 if(!sharedContext(before,after)||samplesBackdrop(before)||samplesBackdrop(after))return;
 const changed=new Map<string,string[]|null>();
 for(const id of new Set([...Object.keys(before.nodes),...Object.keys(after.nodes)])){
  const a=before.nodes[id],b=after.nodes[id];
  if(a===b||JSON.stringify(a)===JSON.stringify(b))continue;
  if(isolatedLeaf(before,after,id)){
    const root=pageRoot(after,id),leaves=changed.get(root);
    if(leaves===undefined)changed.set(root,[id]);
    else if(leaves&&leaves.length<32)leaves.push(id);
    else changed.set(root,null);
  }else{
    if(a)changed.set(pageRoot(before,id),null);
    if(b)changed.set(pageRoot(after,id),null);
  }
 }
 return changed;
}

export function changedSceneRoots(before:DesignDocument,after:DesignDocument):Set<string>|undefined{
 const plan=repaintPlan(before,after);return plan&&new Set(plan.keys());
}

/** Leaf translations may reuse the existing groups as well. */
export function translationChanges(before:DesignDocument,after:DesignDocument):string[]|undefined{
 if(!sharedContext(before,after))return;
 const keys=Object.keys(after.nodes);if(keys.length!==Object.keys(before.nodes).length)return;
 const changed:string[]=[];
 for(const id of keys){const a=before.nodes[id],b=after.nodes[id];if(!a)return;if(a===b)continue;
  if(Object.keys(a).length!==Object.keys(b).length)return;
  for(const key of Object.keys(a) as (keyof typeof a)[]){if(key==='x'||key==='y')continue;const av=a[key],bv=b[key];if(av!==bv&&(typeof av!=='object'||typeof bv!=='object'||JSON.stringify(av)!==JSON.stringify(bv)))return;}
  if(a.x!==b.x||a.y!==b.y){if(b.children.length||b.type==='frame')return;let parent=after.nodes[b.parentId];while(parent){if(parent.mask||parent.opacity<1||parent.blendMode&&parent.blendMode!=='pass-through'||parent.paint.effects?.some(e=>e.visible))return;parent=after.nodes[parent.parentId];}changed.push(id);}
 }
 if(changed.length&&samplesBackdrop(after))return;
 return changed;
}
