import type {DesignDocument,DesignNode} from './types';
import {mergeText} from './text-merge';
export interface SceneChange {path:string[];hadBefore:boolean;before:unknown;hasAfter:boolean;after:unknown}
function same(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>same(v,b[i]));
 if(object(a)&&object(b)){const keys=Object.keys(a).filter(k=>a[k]!==undefined),other=Object.keys(b).filter(k=>b[k]!==undefined);return keys.length===other.length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));}
 return false;
}
/** Structural equality for snapshot guards; transport key order and cloned objects do not imply edits. */
export const sameSceneValue = same;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function diffScene(before:DesignDocument,after:DesignDocument):SceneChange[]{
 const changes:SceneChange[]=[];
 function visit(a:unknown,b:unknown,path:string[],had=true,has=true){
  if(had===has&&same(a,b))return;
  if(path.length===1&&path[0]==='pages'&&Array.isArray(a)&&Array.isArray(b)&&same(a.map(p=>p.id),b.map(p=>p.id))){a.forEach((page,i)=>visit(page,b[i],[...path,page.id]));return;}
  if(path.length===3&&path[0]==='nodes'&&path[2]==='text'&&had&&has&&object(a)&&object(b)){changes.push({path,hadBefore:true,before:a,hasAfter:true,after:b});return;}
  if(had&&has&&object(a)&&object(b)){for(const key of new Set([...Object.keys(a),...Object.keys(b)]))visit(a[key],b[key],[...path,key],Object.hasOwn(a,key)&&a[key]!==undefined,Object.hasOwn(b,key)&&b[key]!==undefined);return;}
  changes.push({path,hadBefore:had,before:had?a:null,hasAfter:has,after:has?b:null});
 }
 visit(before,after,[]);return changes;
}
function mergeChildren(before:unknown,after:unknown,current:unknown):unknown{
 if(![before,after,current].every(a=>Array.isArray(a)&&a.every(v=>typeof v==='string')&&new Set(a).size===a.length))throw new Error('CONFLICT');
 const b=before as string[],a=after as string[],c=current as string[];
 if(!same(b.filter(id=>a.includes(id)),a.filter(id=>b.includes(id)))||!same(b.filter(id=>c.includes(id)),c.filter(id=>b.includes(id))))throw new Error('CONFLICT');
 const result=c.filter(id=>!b.includes(id)||a.includes(id));
 for(let i=0;i<a.length;i++)if(!b.includes(a[i])&&!result.includes(a[i])){
  const next=a.slice(i+1).find(id=>result.includes(id)),prev=a.slice(0,i).reverse().find(id=>result.includes(id));
  const index=next?result.indexOf(next):prev?result.indexOf(prev)+1:result.length;result.splice(index,0,a[i]);
 }
 return result;
}
/** Compare each changed field, preserving unrelated remote updates. Arrays are atomic except child insertions/removals. */
export type ResolveCollision=(change:SceneChange,present:boolean,current:unknown)=>'local'|'remote';
export function applyChanges(scene:DesignDocument,changes:SceneChange[],choose?:ResolveCollision):DesignDocument{
 const result=structuredClone(scene);
 for(const c of changes){
  // The document's root "prototype" is a schema field, not a JS prototype.
  if(!c.path.length||c.path.some((p,i)=>p==='__proto__'||p==='constructor'||p==='prototype'&&i!==0))throw new Error('CONFLICT');
  let parent:Record<string,unknown>=result as unknown as Record<string,unknown>;
  for(const key of c.path.slice(0,-1)){const next=Array.isArray(parent)?parent.find(p=>object(p)&&p.id===key):parent[key];if(!object(next)&&!Array.isArray(next))throw new Error('CONFLICT');parent=next as Record<string,unknown>;}
  const key=c.path.at(-1)!,has=Object.hasOwn(parent,key),value=parent[key];
  if(has===c.hasAfter&&same(value,c.after))continue;
  if(has!==c.hadBefore||has&&!same(value,c.before)){
   try{
   if(key==='text'&&c.path.length===3&&c.path[0]==='nodes'&&has&&c.hadBefore&&c.hasAfter){parent[key]=mergeText(c.before as NonNullable<DesignNode['text']>,c.after as NonNullable<DesignNode['text']>,value as NonNullable<DesignNode['text']>);continue;}
   if(key==='children'&&has&&c.hadBefore&&c.hasAfter){parent[key]=mergeChildren(c.before,c.after,value);continue;}
   }catch(error){if(!choose)throw error;}
   if(!choose)throw new Error('CONFLICT');
   if(choose(c,has,value)==='remote')continue;
  }
  if(c.hasAfter)parent[key]=structuredClone(c.after);else delete parent[key];
 }
 return result;
}
