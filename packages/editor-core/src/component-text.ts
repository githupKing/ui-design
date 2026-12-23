import {normalizeTextRuns, validTextBoundary, type ComponentSwap, type DesignNode, type TextOverrideKey} from '@design/document';
import {automaticLineHeight} from './typography';

const keys:TextOverrideKey[]=[
 'content','runs','fontFamily','fontSize','lineHeight','fontWeight','letterSpacing','color',
 'align','verticalAlign','paragraphSpacing','italic','decoration','textCase','textWidth','kerning','ligatures'
];

function changed(from:DesignNode,to:DesignNode){
 const a=from.text,b=to.text;
 if(!a||!b)return [];
 return keys.filter(key=>{
   if(key==='runs')return JSON.stringify(a.runs||[])!==JSON.stringify(b.runs||[]);
   if(key==='lineHeight'&&to.textAutoLineHeight&&b.lineHeight===automaticLineHeight(b.fontSize))return false;
   if(key==='content'&&to.variableBindings?.textContent)return false;
   if(key==='color'&&(to.variableBindings?.textColor||to.colorStyleId))return false;
   if(to.variableBindings?.[key as keyof typeof to.variableBindings])return false;
   return a[key]!==b[key];
 });
}

// v3 originally stored only "text". Compare against the *previous* master so a
// new master edit does not get mistaken for a local override. Old auto-sized
// labels with just a changed string can carry a stale size from the old master.
function legacyFields(master:DesignNode,instance:DesignNode){
 const fields=changed(master,instance);
 if(fields.includes('content')&&instance.textAutoLineHeight&&master.textAutoLineHeight&&
    fields.every(k=>k==='content'||k==='fontSize'||k==='runs')&&!instance.text?.runs?.length){
   return ['content'] as TextOverrideKey[];
 }
 return fields;
}

export function recordTextFields(ref:ComponentSwap,key:string,old:DesignNode,now:DesignNode,original?:DesignNode){
 const previous=ref.textFields?.[key]??(original?legacyFields(original,old):[]);
 (ref.textFields??={})[key]=[...new Set([...previous,...changed(old,now)])];
}

export function applyTextFields(ref:ComponentSwap,key:string,copy:DesignNode,old:DesignNode,previous?:DesignNode){
 const t=copy.text,local=old.text;
 if(!t||!local)return;
 const fields=ref.textFields?.[key]??legacyFields(previous||copy,old);
 (ref.textFields??={})[key]=fields;
 for(const field of keys){
   if(!fields.includes(field)||field==='runs')continue;
   if(local[field]===undefined)delete t[field];
   else Object.assign(t,{[field]:local[field]});
 }
 // Ranges belong to the string they were authored against. A local run on
 // inherited text must not split surrogate pairs after the master gets shorter.
 if(fields.includes('runs')||fields.includes('content')){
   if(local.runs?.length){
     t.runs=normalizeTextRuns(local.runs,t.content.length)
       .filter(r=>validTextBoundary(t.content,r.start)&&validTextBoundary(t.content,r.end));
   }else delete t.runs;
 }
 if(fields.includes('fontSize')&&!fields.includes('lineHeight')&&copy.textAutoLineHeight&&!copy.variableBindings?.lineHeight&&!copy.textStyleId){
   t.lineHeight=automaticLineHeight(t.fontSize);
 }
}
