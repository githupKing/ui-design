import {registerOutlineSource} from '../../../packages/shared-ui/src/team-fonts';
import {clearFontProbes} from '../../../packages/editor-core/src/fonts';

type LocalFace={family:string;fullName?:string;style?:string;postscriptName?:string};
const queryLocal=(window as Window & {queryLocalFonts?:()=>Promise<LocalFace[]>}).queryLocalFonts;
export const canListFonts=!!queryLocal;
interface Session {
 faces:Map<string,{face:FontFace;file:File}>;
 local?:Map<string,string>;
}
const sessions=new WeakMap<object,Session>();
function session(owner:object){
 let value=sessions.get(owner);
 if(!value){value={faces:new Map()};sessions.set(owner,value);}
 return value;
}
export function clearSessionFonts(owner:object){
 const s=sessions.get(owner);
 sessions.delete(owner);
 if(!s)return;
 for(const {face} of s.faces.values())document.fonts.delete(face);
 clearFontProbes();
}

export async function localFamilies(owner:object,manual=false){
 if(!queryLocal)return;
 const s=session(owner);
 if(!manual){
   const permission=await navigator.permissions?.query({name:'local-fonts' as PermissionName});
   if(permission?.state!=='granted'){delete s.local;return;}
   if(s.local)return s.local;
 }
 const rows=await queryLocal.call(window);
 const catalog=new Map<string,string>();
 for(const {family,postscriptName,fullName,style} of rows){
   if(!family)continue;
   catalog.set(family,[catalog.get(family),postscriptName,fullName,style].filter(Boolean).join(' ').toLowerCase());
 }
 s.local=catalog;
 return catalog;
}

export function temporaryFonts(owner:object){
 return [...session(owner).faces].map(([id,{face,file}])=>({id,family:face.family,label:file.name}));
}

export function removeSessionFont(owner:object,id:string){
 const s=session(owner),loaded=s.faces.get(id);
 if(!loaded)return;
 document.fonts.delete(loaded.face);s.faces.delete(id);
 window.dispatchEvent(new Event('design-fonts-changed'));
}

/** Keep the file local to the open editor. Only the selected family name enters the scene. */
export async function loadSessionFont(owner:object,file:File,reserved:readonly string[]){
 const s=session(owner);
 if(!/\.(woff2?|ttf|otf)$/i.test(file.name)||!file.size||file.size>24*1024*1024)
   throw Error('请选择 24 MB 以内的 TTF、OTF、WOFF 或 WOFF2 文件');
 const bytes=await file.arrayBuffer(),{create}=await import('fontkit');
 const parsed=create(new Uint8Array(bytes));
 if('fonts' in parsed)throw Error('请选择单个字体文件');
 const family=parsed.familyName?.trim();
 if(!family||family.length>100||/["\\,;\x00-\x1f]/.test(family))throw Error('无法识别字体名称');
 if(reserved.some(name=>name.toLowerCase()===family.toLowerCase()))throw Error('已有同名的团队或内置字体，请从对应列表选择');
 const info=parsed as typeof parsed&{'OS/2'?:{usWeightClass:number};variationAxes?:{wght?:{min:number;max:number}}};
 const axis=info.variationAxes?.wght,weight=axis?axis.min+' '+axis.max:String(info['OS/2']?.usWeightClass||400);
 const style=/italic|oblique/i.test(parsed.subfamilyName)?'italic':'normal';
 const id=JSON.stringify([family,style,weight]);
 const face=await new FontFace(family,bytes,{style,weight}).load();
 if(sessions.get(owner)!==s)throw Error('文件已关闭');
 let total=file.size;
 for(const [key,item] of s.faces)if(key!==id)total+=item.file.size;
 if(total>64*1024*1024||(!s.faces.has(id)&&s.faces.size>=20))throw Error('临时字体已达上限，请先移除不用的字体');
 const previous=s.faces.get(id);
 if(previous)document.fonts.delete(previous.face);
 document.fonts.add(face);
 registerOutlineSource(face,async()=>new Uint8Array(await file.arrayBuffer()));
 s.faces.set(id,{face,file});
 window.dispatchEvent(new Event('design-fonts-changed'));
 return family;
}
