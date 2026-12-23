import {assertDocument,isVariableAlias,variableCollection,type DesignDocument,type VariableLiteral} from '@design/document';
function identifier(name:string,id:string){const base=name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'');return (/^[a-zA-Z_]/.test(base)?base:'token-'+base)||id;}
const quoted=(value:string)=>'"'+Array.from(value).map(c=>/[a-zA-Z0-9 _-]/.test(c)?c:'\\'+c.codePointAt(0)!.toString(16)+' ').join('')+'"';
const literal=(value:VariableLiteral,type:string)=>type==='string'?quoted(String(value)):String(value);
/** CSS aliases remain references, so changing one collection's mode updates all consumers. */
export function exportDesignTokens(doc:DesignDocument,format:'json'|'css'|'scss'){
 assertDocument(doc);const vars=doc.variables,names=new Map<string,string>(),used=new Set<string>();
 const name=(id:string,hint:string)=>{let n=identifier(hint,id),i=2;const base=n;while(used.has(n))n=base+'-'+i++;used.add(n);names.set(id,n);return n;};
 for(const [id,v] of Object.entries(vars?.items||{}))name(id,v.codeName||v.name);
 const styleTokens:Record<string,VariableLiteral>={};for(const [id,s] of Object.entries(doc.styles)){const prefix=name('style:'+id,s.name);if(s.kind==='color')styleTokens[prefix]=s.value;else if(s.kind==='text')for(const [key,value] of Object.entries(s.value))styleTokens[prefix+'-'+key]=value;}
 if(format==='json')return JSON.stringify({version:1,collections:vars?{default:{name:'默认集合',modes:vars.modes,mode:vars.mode},...vars.collections}: {},variables:Object.fromEntries(Object.entries(vars?.items||{}).map(([id,v])=>[id,{name:v.name,codeName:names.get(id),type:v.type,collectionId:v.collectionId||'default',values:v.values,description:v.description||''}])),styles:doc.styles},null,2)+'\n';
 const lines=['/* Design tokens. Mode attributes are independent per collection. */'],rows:string[]=[];
 for(const [id,v] of Object.entries(vars?.items||{})){const mode=variableCollection(vars!,v.collectionId)!.mode,value=v.values[mode];rows.push(`  --${names.get(id)}: ${isVariableAlias(value)?`var(--${names.get(value.alias)})`:literal(value,v.type)};`);}
 for(const [key,v] of Object.entries(styleTokens))rows.push(`  --${key}: ${typeof v==='string'&&!/^#[0-9a-fA-F]{8}$/.test(v)?quoted(v):String(v)};`);
 lines.push(':root {',...rows,'}');
 if(vars)for(const cid of ['default',...Object.keys(vars.collections||{})]){const collection=variableCollection(vars,cid)!;for(const mode of collection.modes){lines.push(`[data-token-${identifier(cid,cid)}=${quoted(mode)}] {`);for(const [id,v] of Object.entries(vars.items))if((v.collectionId||'default')===cid){const value=v.values[mode];lines.push(`  --${names.get(id)}: ${isVariableAlias(value)?`var(--${names.get(value.alias)})`:literal(value,v.type)};`);}lines.push('}');}}
 if(format==='scss')for(const n of [...Object.keys(vars?.items||{}).map(id=>names.get(id)!),...Object.keys(styleTokens)])lines.push(`$${n}: var(--${n});`);
 return lines.join('\n')+'\n';
}
