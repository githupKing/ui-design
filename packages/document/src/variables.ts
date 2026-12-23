import type {DesignDocument,DesignNode,VariableField,DesignVariable,VariableLiteral,VariableValue,Variables} from './types';
import {editTextContent} from './appearance';
import {textLayerName} from './text-display';
import {scalePath} from './vector';
import {resizeBoolean} from './editable-boolean';

export const defaultCollectionId='default';
export const isVariableAlias=(value:VariableValue):value is {alias:string}=>typeof value==='object'&&value!==null;
export function variableCollection(vars:Variables,id=defaultCollectionId){return id===defaultCollectionId?{name:'默认集合',modes:vars.modes,mode:vars.mode}:vars.collections?.[id];}
export function variableContext(doc:DesignDocument,nodeId?:string):Record<string,string>{
 const result:Record<string,string>={};let id=nodeId;
 for(let depth=0;id&&depth<33;depth++){const n=doc.nodes[id];if(!n)break;for(const [key,value] of Object.entries(n.variableModes||{}))if(!Object.hasOwn(result,key))result[key]=value;id=n.parentId;}
 return result;
}
export function resolveVariable(doc:DesignDocument,id:string,nodeId?:string,context?:Record<string,string>):VariableLiteral{
 const vars=doc.variables,selected=context||variableContext(doc,nodeId),active=new Set<string>();
 const read=(key:string):VariableLiteral=>{
  if(active.has(key)||active.size>=64)throw new Error('变量引用形成循环或超过 64 层');
  const item=vars?.items[key];if(!item||!vars)throw new Error('引用的变量不存在');
  const cid=item.collectionId||defaultCollectionId,col=variableCollection(vars,cid);if(!col)throw new Error('变量集合不存在');
  const mode=selected[cid]||col.mode,value=item.values[mode];if(value===undefined)throw new Error('变量模式不存在');
  if(!isVariableAlias(value))return value;active.add(key);const result=read(value.alias);active.delete(key);return result;
 };return read(id);
}
export const variableFields:Record<VariableField,{label:string;type:DesignVariable['type'];min?:number;max?:number}>={
 fill:{label:'填充颜色',type:'color'},stroke:{label:'描边颜色',type:'color'},textColor:{label:'文字颜色',type:'color'},textContent:{label:'文本内容',type:'string'},visible:{label:'显示图层',type:'boolean'},fontFamily:{label:'字体',type:'string'},
 radius:{label:'圆角',type:'number',min:0,max:10000},opacity:{label:'不透明度 (0–1)',type:'number',min:0,max:1},width:{label:'宽度',type:'number',min:0,max:100000},height:{label:'高度',type:'number',min:0,max:100000},fontSize:{label:'字号',type:'number',min:1,max:1000},gap:{label:'布局间距',type:'number',min:0,max:10000},
 strokeWidth:{label:'描边宽度',type:'number',min:0,max:1000},lineHeight:{label:'行高',type:'number',min:1,max:2000},letterSpacing:{label:'字间距',type:'number',min:-100,max:1000},paragraphSpacing:{label:'段落间距',type:'number',min:0,max:10000},
 paddingTop:{label:'上内边距',type:'number',min:0,max:10000},paddingRight:{label:'右内边距',type:'number',min:0,max:10000},paddingBottom:{label:'下内边距',type:'number',min:0,max:10000},paddingLeft:{label:'左内边距',type:'number',min:0,max:10000},lineGap:{label:'换行间距',type:'number',min:0,max:10000}
};
const textFields=new Set<VariableField>(['textColor','textContent','fontSize','fontFamily','lineHeight','letterSpacing','paragraphSpacing']);
const layoutFields=new Set<VariableField>(['gap','lineGap','paddingTop','paddingRight','paddingBottom','paddingLeft']);
export function supportsVariable(n:DesignNode,field:VariableField){if(textFields.has(field))return n.type==='text';if(layoutFields.has(field))return n.type==='frame'&&!!n.layout;if(field==='height')return n.type!=='line'&&!n.textAutoHeight&&!n.textAutoWidth&&n.type!=='group';if(field==='width')return n.type!=='group'&&!n.textAutoWidth;return !!variableFields[field];}
export function variableDependencies(vars:Variables,ids:Iterable<string>):Set<string>{
 const result=new Set(ids),pending=[...result];for(let i=0;i<pending.length;i++)for(const value of Object.values(vars.items[pending[i]]?.values||{}))if(isVariableAlias(value)&&!result.has(value.alias)){result.add(value.alias);pending.push(value.alias);}return result;
}
export function variableIssues(doc:DesignDocument):string[]{
 const issues:string[]=[],vars=doc.variables;if(!vars){if(Object.values(doc.nodes).some(n=>Object.keys(n.variableBindings||{}).length||Object.keys(n.variableModes||{}).length))issues.push('Variable definitions are missing');return issues;}
 if(vars.collections?.[defaultCollectionId])issues.push('Reserved variable collection ID');
 for(const col of [variableCollection(vars)!,...Object.values(vars.collections||{})])if(!col.modes.includes(col.mode))issues.push('Unknown variable mode');
 const literals=new Map<string,VariableLiteral[]>(),depths=new Map<string,number>(),active=new Set<string>();
 const visit=(id:string):VariableLiteral[]=>{
  if(active.has(id)||active.size>=64){issues.push('Variable alias cycle or depth limit');return [];}
  const cached=literals.get(id);if(cached)return cached;
  const item=vars.items[id];if(!item){issues.push('Missing variable alias target');return [];}
  const col=variableCollection(vars,item.collectionId);if(!col){issues.push('Unknown variable collection');return [];}
  if(Object.keys(item.values).length!==col.modes.length||col.modes.some(m=>!Object.hasOwn(item.values,m)))issues.push('Variable values must cover every collection mode');
  const values:VariableLiteral[]=[];let depth=1;active.add(id);
  for(const value of Object.values(item.values)){
   if(isVariableAlias(value)){const target=vars.items[value.alias];if(!target||target.type!==item.type)issues.push('Variable alias type mismatch');else {values.push(...visit(value.alias));depth=Math.max(depth,1+(depths.get(value.alias)||0));}}
   else {if(item.type==='number'?typeof value!=='number'||!Number.isFinite(value):item.type==='boolean'?typeof value!=='boolean':typeof value!=='string'||item.type==='color'&&!/^#[0-9a-fA-F]{8}$/.test(value))issues.push('Invalid variable type');values.push(value);}
  }
  active.delete(id);depths.set(id,depth);if(depth>64)issues.push('Variable alias depth limit');const unique=[...new Set(values)];literals.set(id,unique);return unique;
 };
 Object.keys(vars.items).forEach(visit);
 for(const n of Object.values(doc.nodes)){
  if(n.variableModes&&(Object.entries(n.variableModes).some(([id,mode])=>!variableCollection(vars,id)?.modes.includes(mode))))issues.push('Invalid container variable mode: '+n.id);
  for(const [field,id] of Object.entries(n.variableBindings||{}) as [VariableField,string][]){const variable=vars.items[id],spec=variableFields[field];
   if(!variable||!spec||variable.type!==spec.type||!supportsVariable(n,field)){issues.push('Invalid variable binding: '+n.id);continue;}
   const values=literals.get(id)||[];
   if(variable.type==='number'&&values.some(v=>Number(v)<spec.min!||Number(v)>spec.max!))issues.push('Variable outside property limits: '+n.id);
   if(field==='fontFamily'&&values.some(v=>typeof v!=='string'||!v.trim()||v.length>120))issues.push('Invalid font family variable');
  }
 }
 return issues;
}
export function materializeVariables(doc:DesignDocument){
 const issues=variableIssues(doc);if(issues.length)throw new Error(issues.join('; '));
 for(const n of Object.values(doc.nodes))for(const [field,id] of Object.entries(n.variableBindings||{}) as [VariableField,string][]){
  const value=resolveVariable(doc,id,n.id);
  if(field==='fill'){n.paint.fill=String(value);if(n.paint.fills?.length)n.paint.fills[0]={type:'solid',color:String(value),visible:true};}
  else if(field==='stroke'){n.paint.stroke=String(value);if(n.paint.strokes?.length)n.paint.strokes[0].color=String(value);}
  else if(field==='strokeWidth'){n.paint.strokeWidth=Number(value);if(n.paint.strokes?.length)n.paint.strokes[0].width=Number(value);}
  else if(field==='radius'){n.paint.radius=Number(value);if(n.paint.cornerRadii)n.paint.cornerRadii=[Number(value),Number(value),Number(value),Number(value)];}
  else if(field==='visible')n.visible=Boolean(value);
  else if(field==='textColor')n.text!.color=String(value);
  else if(field==='fontFamily')n.text!.fontFamily=String(value);
  else if(field==='textContent'){
   n.text=editTextContent(n.text!,String(value));
   if(n.textAutoName)n.name=textLayerName(n.text.content);
  }
  else if(textFields.has(field))Object.assign(n.text!,{[field]:Number(value)});
  else if(field.startsWith('padding'))n.layout!.padding[['paddingTop','paddingRight','paddingBottom','paddingLeft'].indexOf(field)]=Number(value);
  else if(field==='gap'||field==='lineGap')n.layout![field]=Number(value);
  else {if(field==='width'||field==='height')resizeBoolean(n,field==='width'?Number(value):n.width,field==='height'?Number(value):n.height);if(n.path&&(field==='width'||field==='height'))scalePath(n.path,field==='width'?(n.width?Number(value)/n.width:1):1,field==='height'?(n.height?Number(value)/n.height:1):1);Object.assign(n,{[field]:Number(value)});}
 }
}
// Inspector controls send whole paint/text/layout objects. Only detach the slot actually edited.
export function boundProperty(node:DesignNode,field:VariableField):unknown{
 const {paint,text,layout}=node;
 switch(field){
  case 'fill':return [paint.fill,paint.fills?.[0]?.type==='solid'?paint.fills[0].color??paint.fill:paint.fills?.[0]?.type??paint.fill];
  case 'stroke':return [paint.stroke,paint.strokes?.[0]?.color??paint.stroke];
  case 'strokeWidth':return [paint.strokeWidth,paint.strokes?.[0]?.width??paint.strokeWidth];
  case 'radius':return [paint.radius,paint.cornerRadii];
  case 'textContent':return text?.content;
  case 'textColor':return text?.color;
  case 'gap':case 'lineGap':return layout?.[field];
  case 'paddingTop':case 'paddingRight':case 'paddingBottom':case 'paddingLeft':return layout?.padding[['paddingTop','paddingRight','paddingBottom','paddingLeft'].indexOf(field)];
  case 'width':case 'height':case 'visible':case 'opacity':return node[field];
  default:return text?.[field];
 }
}
export function unbindPatched(n:DesignNode,patch:Partial<DesignNode>){
 if(!n.variableBindings)return;
 const updated={...n,...patch};
 for(const field of Object.keys(n.variableBindings) as VariableField[]){
  if(Object.hasOwn(patch,field)||JSON.stringify(boundProperty(n,field))!==JSON.stringify(boundProperty(updated,field))||
      ((patch.textAutoHeight||patch.textAutoWidth)&&field==='height')||(patch.textAutoWidth&&field==='width'))delete n.variableBindings[field];
 }
 if(!Object.keys(n.variableBindings).length)delete n.variableBindings;
}
