import type {DesignDocument,DesignNode,Fill} from './types';
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function color(a:string,b:string,t:number){if(!/^#[\da-f]{8}$/i.test(a)||!/^#[\da-f]{8}$/i.test(b))return b;return '#'+[1,3,5,7].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');}
function fills(a:Fill[]|undefined,b:Fill[]|undefined,t:number){return b?.map((target,i)=>{const source=a?.[i];if(!source||source.type!==target.type)return target;if(source.type==='solid'&&target.type==='solid')return {...target,color:color(source.color,target.color,t)};if(source.type!=='solid'&&target.type!=='solid'&&source.stops.length===target.stops.length)return {...target,angle:mix(source.angle,target.angle,t),center:target.center.map((v,i)=>mix(source.center[i],v,t)) as [number,number],radius:mix(source.radius,target.radius,t),stops:target.stops.map((s,i)=>({offset:mix(source.stops[i].offset,s.offset,t),color:color(source.stops[i].color,s.color,t)}))};return target;});}
function compatiblePath(a:DesignNode,b:DesignNode){
 return !b.path||a.path?.contours.length===b.path.contours.length&&
   b.path.contours.every((c,i)=>c.closed===a.path!.contours[i].closed&&c.anchors.length===a.path!.contours[i].anchors.length);
}

function tween(source:DesignNode,target:DesignNode,root:boolean,progress:number){
 const t=Math.max(0,Math.min(1,progress)),n={...target};
 if(!root){
   n.x=mix(source.x,target.x,progress);n.y=mix(source.y,target.y,progress);
   for(const field of ['width','height','opacity'] as const)n[field]=mix(source[field],target[field],t);
 }
 n.rotation=source.rotation+(((target.rotation-source.rotation+540)%360)-180)*progress;
 n.paint={...n.paint,fill:color(source.paint.fill,target.paint.fill,t),stroke:color(source.paint.stroke,target.paint.stroke,t),strokeWidth:mix(source.paint.strokeWidth,target.paint.strokeWidth,t),radius:mix(source.paint.radius,target.paint.radius,t)};
 if(n.paint.fills)n.paint.fills=fills(source.paint.fills,target.paint.fills,t);
 if(n.text&&source.text)n.text={...n.text,fontSize:mix(source.text.fontSize,n.text.fontSize,t),lineHeight:mix(source.text.lineHeight,n.text.lineHeight,t),color:color(source.text.color,n.text.color,t)};
 if(n.path&&source.path){
   n.path=structuredClone(n.path);
   for(const [ci,c] of n.path.contours.entries())for(const [ai,a] of c.anchors.entries())
     for(const field of ['x','y','inX','inY','outX','outY'] as const)
       a[field]=mix(source.path.contours[ci].anchors[ai][field],a[field],t);
 }
 return n;
}

/** Match sibling names in order once per transition. Only the roots of unmatched
 * subtrees fade, so grouping layers does not multiply the fade. */
export function compilePrototypeMorph(doc:DesignDocument,from:string,to:string,boardOnly=false){
 if(from===to||!doc.nodes[from]||!doc.nodes[to])return ()=>doc;
 const base:DesignDocument['nodes']=boardOnly?{}:{...doc.nodes};
 const pairs:[DesignNode,DesignNode][]=[],enter:DesignNode[]=[],leave:DesignNode[]=[];
 let serial=0;
 function copyTree(n:DesignNode){
   base[n.id]=n;
   for(const id of n.children)copyTree(doc.nodes[id]);
 }
 function ghost(n:DesignNode,parentId:string):DesignNode{
   let id:string;
   do{id='motion_'+serial++;}while(doc.nodes[id]);
   const children=n.children.map(k=>ghost(doc.nodes[k],id).id);
   const mask=n.mask&&{...n.mask,sourceId:children[n.children.indexOf(n.mask.sourceId)]};
   const copy={...n,id,parentId,children,mask,interactions:undefined,prototypeWidget:undefined};
   base[id]=copy;return copy;
 }
 const key=(n:DesignNode)=>n.type+'|'+n.name;
 function match(a:DesignNode,b:DesignNode){
   base[b.id]=b;
   const byKey=new Map<string,string[]>(),remaining=new Set(a.children);
   for(let i=a.children.length-1;i>=0;i--){
     const id=a.children[i],k=key(doc.nodes[id]);
     if(!byKey.has(k))byKey.set(k,[]);
     byKey.get(k)!.push(id);
   }
   for(const id of b.children){
     const child=doc.nodes[id],prior=byKey.get(key(child))?.pop(),prev=prior&&doc.nodes[prior];
     if(prev&&prev.visible===child.visible&&prev.text?.content===child.text?.content&&prev.assetId===child.assetId&&compatiblePath(prev,child)){
       remaining.delete(prev.id);match(prev,child);
     }else{
       if(boardOnly)copyTree(child);
       enter.push(child);
     }
   }
   if(remaining.size&&!b.mask){
     // Merge in one pass even when thousands of old siblings disappear.
     const children:string[]=[];let next=0;
     for(const id of a.children){
       if(!remaining.has(id)){children.push(b.children[next++]);continue;}
       const old=doc.nodes[id];if(!old.visible)continue;
       const clone=ghost(old,b.id);
       leave.push(clone);children.push(clone.id);
     }
     base[b.id]={...b,children:children.concat(b.children.slice(next))};
   }
   pairs.push([a,base[b.id]]);
 }
 match(doc.nodes[from],doc.nodes[to]);
 return (progress:number)=>{
   const nodes={...base},t=Math.min(1,Math.max(0,progress));
   for(const [a,b] of pairs)nodes[b.id]=tween(a,b,b.id===to,progress);
   for(const n of enter)nodes[n.id]={...n,opacity:n.opacity*t};
   for(const n of leave)nodes[n.id]={...n,opacity:n.opacity*(1-t)};
   return {...doc,nodes};
 };
}

export function prototypeMorph(doc:DesignDocument,from:string,to:string,progress:number){
 return progress>=1?doc:compilePrototypeMorph(doc,from,to)(Math.max(0,progress));
}
