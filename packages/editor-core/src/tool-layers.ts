import {fillLayers,resolveNode,strokeLayers,strokeMaxWidth,type DesignDocument,type DesignNode,type NodeType} from '@design/document';
import {topLevelSelection,isDescendant} from './geometry';
import {instanceRoot} from './components';
import {renamePreview,type RenameOptions} from './batch-editing';

export interface LayerScope {pageId:string;selection:string[];page:boolean}
export function scopedLayers(doc:DesignDocument,scope:LayerScope,descend=true){
  const page=doc.pages.find(p=>p.id===scope.pageId);
  if(!page)throw Error('页面已变化，请重新打开工具');
  const selected=scope.selection.filter(id=>isDescendant(doc,id,page.id));
  const roots=scope.page?page.children:descend?topLevelSelection(doc,selected):selected;
  const nodes:DesignNode[]=[];
  function visit(n:DesignNode){
    if(!n.visible)return;
    nodes.push(n);
    if(descend)for(const id of n.children)visit(doc.nodes[id]);
  }
  for(const id of new Set(roots)){
    const n=doc.nodes[id];if(!n)continue;
    let p=doc.nodes[n.parentId];while(p?.visible)p=doc.nodes[p.parentId];
    if(!p)visit(n);
  }
  return nodes;
}
export function editableLayer(doc:DesignDocument,n:DesignNode){
  for(let p=n;p;p=doc.nodes[p.parentId])if(!p.visible||p.locked)return false;
  return true;
}
export const layerTypeLabels:Record<NodeType,string>={frame:'画板',group:'编组',rect:'矩形',ellipse:'椭圆',line:'线条',text:'文字',image:'图片',path:'路径'};
export function namePlan(doc:DesignDocument,scope:LayerScope,children:boolean,kind:NodeType|'all',query:string,options:RenameOptions){
  const nodes=scopedLayers(doc,scope,children||scope.page).filter(n=>(kind==='all'||n.type===kind)&&n.name.toLowerCase().includes(query.trim().toLowerCase()));
  const ids=nodes.filter(n=>{
    const instance=instanceRoot(doc,n.id);
    return editableLayer(doc,n)&&(!instance||instance.id===n.id||!!n.text);
  }).map(n=>n.id);
  const rows=renamePreview(doc,ids,options);
  return {ids,rows,skipped:nodes.length-ids.length,changed:rows.filter(r=>r.original!==r.name).length};
}

export const checks={font:'字体',size:'字号',color:'颜色',spacing:'间距'};
export type CheckKind=keyof typeof checks;
export interface ToolIssue {id:string;kind:CheckKind;field:string;actual:string;expected:string}
export interface GuideRules {minSize:number;step:number;families:string;colors:string}
function list(text:string){return text.split(/[,，\n]/).map(s=>s.trim()).filter(Boolean);}
export function fileRules(doc:DesignDocument):GuideRules{
  const fonts=new Set<string>(),colors=new Set<string>();
  for(const style of Object.values(doc.styles)){
    if(style.kind==='text'){fonts.add(style.value.fontFamily);colors.add(style.value.color.toUpperCase());}
    if(style.kind==='color')colors.add(style.value.toUpperCase());
  }
  for(const v of Object.values(doc.variables?.items||{}))if(v.type==='color'){
    for(const value of Object.values(v.values))if(typeof value==='string'&&/^#[\da-f]{6}([\da-f]{2})?$/i.test(value))colors.add(value.toUpperCase());
  }
  return {minSize:12,step:4,families:[...fonts].join(', '),colors:[...colors].map(c=>c.length===9?c.replace(/FF$/,''):c).join(', ')};
}
export function auditLayers(doc:DesignDocument,scope:LayerScope,rules:GuideRules){
  if(!Number.isFinite(rules.minSize)||rules.minSize<0||rules.minSize>1000||!Number.isFinite(rules.step)||rules.step<0||rules.step>512)throw Error('请检查字号与间距，填 0 可关闭对应检查');
  const families=new Set(list(rules.families).map(v=>v.toLowerCase())),colors=new Set(list(rules.colors).map(v=>{
    const value=v.replace(/^#/,'').toUpperCase();
    if(!/^([0-9A-F]{6}|[0-9A-F]{8})$/.test(value))throw Error('颜色请用 6 位或 8 位 HEX 值，用逗号分隔');
    return '#'+value+(value.length===6?'FF':'');
  }));
  const issues:ToolIssue[]=[],nodes=scopedLayers(doc,scope);
  for(const raw of nodes){
    const n=raw.colorStyleId||raw.strokeStyleId||raw.textStyleId?resolveNode(doc,raw.id):raw;
    const seen=new Set<string>();
    const add=(kind:CheckKind,field:string,actual:string,expected:string)=>{
      const key=field+'\n'+actual;if(seen.has(key))return;
      seen.add(key);issues.push({id:n.id,kind,field,actual,expected});
    };
    const color=(v:string,field:string)=>{
      const value=v.toUpperCase();
      if(colors.size&&!(value.length===9&&value.endsWith('00'))&&!colors.has(value))add('color',field,value,'使用允许的颜色');
    };
    function font(t:{fontFamily?:string;fontSize?:number;color?:string}){
      if(t.fontFamily&&families.size&&!families.has(t.fontFamily.toLowerCase()))add('font','字体',t.fontFamily,'使用指定字体');
      if(t.fontSize!==undefined&&t.fontSize<rules.minSize)add('size','字号',t.fontSize+' px','至少 '+rules.minSize+' px');
      if(t.color)color(t.color,'文字颜色');
    }
    if(n.text){font(n.text);for(const run of n.text.runs||[])font(run.style);}
    if(colors.size){
      if(!n.assetId&&['frame','rect','path','ellipse'].includes(n.type))for(const f of fillLayers(n.paint)){
        if(!f.visible)continue;
        if(f.type==='solid')color(f.color,'填充');else for(const stop of f.stops)color(stop.color,'渐变色标');
      }
      for(const stroke of strokeLayers(n.paint))if(stroke.visible&&strokeMaxWidth(stroke)>0)color(stroke.color,'描边');
    }
    if(rules.step&&n.layout&&n.layout.mode!=='none'){
      const check=(v:number,key:string)=>{
        if(Math.abs(v/rules.step-Math.round(v/rules.step))>1e-5)add('spacing',key,v+' px',rules.step+' px 的倍数');
      };
      if(n.layout.justify!=='space-between')check(n.layout.gap,'子项间距');
      if(n.layout.wrap&&n.layout.lineGap!==undefined)check(n.layout.lineGap,'行间距');
      n.layout.padding.forEach((v,i)=>check(v,['上','右','下','左'][i]+'内边距'));
    }
  }
  return {issues,count:nodes.length};
}
