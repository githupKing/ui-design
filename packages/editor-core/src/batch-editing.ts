import type {DesignDocument} from '@design/document';
import {isLocked} from './geometry';

export interface RenameOptions {mode:'rename'|'replace';pattern:string;find:string;replacement:string;start:number;padding:number;reverse:boolean}
export const defaultRenameOptions:RenameOptions={mode:'rename',pattern:'{name}',find:'',replacement:'',start:1,padding:1,reverse:false};
export function renamePreview(doc:DesignDocument,ids:string[],options:RenameOptions){
  const selected=new Set(ids),ordered:string[]=[];
  const walk=(id:string)=>{const n=doc.nodes[id];if(!n)return;if(selected.has(id))ordered.push(id);[...n.children].reverse().forEach(walk);};
  doc.pages.forEach(p=>[...p.children].reverse().forEach(walk));
  if(!Number.isInteger(options.start)||options.start<0||options.start>1000000||!Number.isInteger(options.padding)||options.padding<1||options.padding>8)throw new Error('请输入有效的起始序号和位数');
  return ordered.map((id,i)=>{const original=doc.nodes[id].name,index=options.start+(options.reverse?ordered.length-1-i:i);
    const name=options.mode==='replace'?(options.find?original.split(options.find).join(options.replacement):original):options.pattern.replace(/\{name\}|\{n\}/g,token=>token==='{name}'?original:String(index).padStart(options.padding,'0'));
    return {id,original,name:name.trim(),error:isLocked(doc,id)?'图层或父级已锁定':!name.trim()?'名称不能为空':name.trim().length>120?'名称不能超过 120 个字符':''};
  });
}

export interface NudgePreferences {small:number;large:number}
export const defaultNudgePreferences:NudgePreferences={small:1,large:10};
export const nudgePreferenceKey='jiezhou.editor.nudge.v1';
export function validNudgePreferences(value:unknown):value is NudgePreferences{
  const v=value as NudgePreferences;return !!v&&[v.small,v.large].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=.01&&n<=10000);
}
export function loadNudgePreferences():NudgePreferences{try{const value=JSON.parse(localStorage.getItem(nudgePreferenceKey)||'null');if(validNudgePreferences(value))return value;}catch{}return {...defaultNudgePreferences};}
export function saveNudgePreferences(value:NudgePreferences){if(!validNudgePreferences(value))throw new Error('微调步长应为 0.01–10000 px');localStorage.setItem(nudgePreferenceKey,JSON.stringify(value));}
