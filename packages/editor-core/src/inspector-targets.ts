import type {Constraints,DesignDocument,DesignNode} from '@design/document';
import {isLocked,topLevelSelection} from './geometry';
import {autoLayoutParent} from './layout-editing';

export type GeometryKey='x'|'y'|'width'|'height';

// Use the same size/position rules as the single-layer inspector. A parent and
// its child must never both get scaled during one geometry edit.
export function inspectorTargets(doc:DesignDocument,ids:string[]){
  const geometry:Record<GeometryKey,DesignNode[]>={x:[],y:[],width:[],height:[]};
  const constraints:DesignNode[]=[],texts:string[]=[];
  const roots=topLevelSelection(doc,ids);
  for(const id of roots){
    if(isLocked(doc,id))continue;
    const n=doc.nodes[id],flow=autoLayoutParent(doc,id)?.layout;
    if(!flow){
      geometry.x.push(n);geometry.y.push(n);
      if(doc.nodes[n.parentId]?.type==='frame')constraints.push(n);
    }
    const stretch=flow?.align==='stretch'?(flow.mode==='horizontal'?'height':'width'):undefined;
    if(stretch&&(n.type==='group'||n.constrainProportions))continue;
    if(stretch!=='width')geometry.width.push(n);
    if(stretch!=='height'&&n.type!=='line'&&!n.textAutoHeight&&!n.textAutoWidth)geometry.height.push(n);
  }
  // Only explicitly selected text layers. Do not recurse into a selected button or avatar.
  for(const id of new Set(ids))if(doc.nodes[id]?.text&&!isLocked(doc,id))texts.push(id);
  return {geometry,constraints,texts};
}

export function constraintChanges(nodes:DesignNode[],axis:keyof Constraints,value:Constraints[typeof axis]){
  return nodes.map(n=>({id:n.id,changes:{constraints:{
    horizontal:'start' as const,vertical:'start' as const,...n.constraints,[axis]:value
  }}}));
}
