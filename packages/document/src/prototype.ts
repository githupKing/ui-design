import {validTextLink} from './links';
import {materializePrototypeWidgets,widgetIssues} from './prototype-widgets';
import type {DesignDocument,PrototypeInteraction,PrototypeTrigger,PrototypeValue,VariableField,VariableLiteral} from './types';
import {variableFields,resolveVariable,variableDependencies,materializeVariables} from './variables';
export function prototypeFrames(doc:DesignDocument){return doc.pages.flatMap(p=>p.children.map(id=>doc.nodes[id])).filter(n=>n?.type==='frame');}
export function validPrototypeValue(doc:DesignDocument,value:PrototypeValue,assignment=false){
 const variable=doc.variables?.items[value.variableId];if(!variable)return false;
 if(variable.type==='number'?(typeof value.value!=='number'||!Number.isFinite(value.value)):variable.type==='boolean'?typeof value.value!=='boolean':typeof value.value!=='string'||(variable.type==='color'&&!/^#[0-9a-fA-F]{8}$/.test(value.value)))return false;
 if(assignment&&typeof value.value==='number')for(const n of Object.values(doc.nodes))for(const [field,id] of Object.entries(n.variableBindings||{}))if(variableDependencies(doc.variables!,[id]).has(value.variableId)){const limits=variableFields[field as VariableField];if(limits.min!==undefined&&(value.value<limits.min||value.value>limits.max!))return false;}
 return true;
}
function boardOf(doc:DesignDocument,id:string){
 for(let depth=0;depth<=32;depth++){
  const n=doc.nodes[id];if(!n)return;
  if(!doc.nodes[n.parentId])return n.type==='frame'?id:undefined;
  id=n.parentId;
 }
}
export function validScrollTarget(doc:DesignDocument,id:string,target?:string){
 const scope=boardOf(doc,id);
 return !!scope&&!!target&&scope!==target&&target!==id&&scope===boardOf(doc,target);
}
export function prototypeIssues(doc:DesignDocument){
 const issues:string[]=[],frames=new Set(prototypeFrames(doc).map(n=>n.id));if(doc.prototype&&!frames.has(doc.prototype.startFrameId))issues.push('Prototype start frame is missing');
 for(const n of Object.values(doc.nodes)){const triggers=new Set<string>();for(const a of n.interactions||[]){
  if(triggers.has(a.trigger))issues.push('Duplicate prototype trigger: '+n.id);triggers.add(a.trigger);
  if(a.trigger==='afterDelay'&&!frames.has(n.id))issues.push('Delay trigger requires a top-level frame: '+n.id);
  if(['navigate','overlay'].includes(a.action)&&(!a.targetId||!frames.has(a.targetId)))issues.push('Prototype target frame is missing: '+n.id);
  if(a.action==='scrollTo'?!validScrollTarget(doc,n.id,a.targetId):a.scrollMargin!==undefined)issues.push('Invalid prototype scroll destination: '+n.id);
  if(a.action==='openUrl'?a.trigger!=='click'||!validTextLink(a.url):a.url!==undefined)issues.push('Invalid prototype URL: '+n.id);
  if(['back','closeOverlay','setVariable','openUrl'].includes(a.action)&&a.targetId)issues.push('Unexpected prototype target: '+n.id);
  if(a.action==='setVariable'&&!a.assignment)issues.push('Variable action requires an assignment');
  if(a.assignment&&!validPrototypeValue(doc,a.assignment,true))issues.push('Invalid prototype variable assignment');
  if(a.condition&&(!validPrototypeValue(doc,a.condition)||!['eq','neq'].includes(a.condition.operator)&&typeof a.condition.value!=='number'))issues.push('Invalid prototype condition');
  if(a.elseTargetId&&(!a.condition||!frames.has(a.elseTargetId)))issues.push('Invalid alternative prototype target');
 }}return issues;
}
export function cleanPrototype(doc:DesignDocument){
 const frames=new Set(prototypeFrames(doc).map(n=>n.id));if(doc.prototype&&!frames.has(doc.prototype.startFrameId))delete doc.prototype;
 for(const n of Object.values(doc.nodes))if(n.interactions){
  n.interactions=n.interactions.filter(a=>(a.action!=='scrollTo'||validScrollTarget(doc,n.id,a.targetId))&&(a.trigger!=='afterDelay'||frames.has(n.id))&&(!['navigate','overlay'].includes(a.action)||!!a.targetId&&frames.has(a.targetId))&&(!a.condition||!!doc.variables?.items[a.condition.variableId])&&(!a.assignment||!!doc.variables?.items[a.assignment.variableId]));
  for(const a of n.interactions)if(a.elseTargetId&&!frames.has(a.elseTargetId))delete a.elseTargetId;
  if(!n.interactions.length)delete n.interactions;
 }
}
export function triggerInteraction(doc:DesignDocument,id:string,frame:string,trigger:PrototypeTrigger):PrototypeInteraction|undefined{
 for(let depth=0;depth<32;depth++){const n=doc.nodes[id];if(!n)return;const action=n.interactions?.find(a=>a.trigger===trigger);if(action)return action;if(id===frame)return;id=n.parentId;}
}
export const clickInteraction=(doc:DesignDocument,id:string,frame:string)=>triggerInteraction(doc,id,frame,'click');
export interface PrototypeState{frame:string;overlay?:string;overlays?:string[];history:string[];variables?:Record<string,VariableLiteral>;assignments?:Record<string,VariableLiteral>;widgetValues?:Record<string,VariableLiteral>}
export function initialPrototypeState(doc:DesignDocument,frame:string):PrototypeState{return {frame,history:[],variables:Object.fromEntries(Object.entries(doc.variables?.items||{}).map(([id])=>[id,resolveVariable(doc,id,frame)]))};}
export function overlayStack(state:PrototypeState){return state.overlays|| (state.overlay?[state.overlay]:[]);}
function conditionPasses(state:PrototypeState,action:PrototypeInteraction){
 const c=action.condition;if(!c)return true;const actual=state.variables?.[c.variableId],{value,operator}=c;
 return operator==='eq'?actual===value:operator==='neq'?actual!==undefined&&actual!==value:typeof actual==='number'&&typeof value==='number'&&(operator==='gt'?actual>value:operator==='gte'?actual>=value:operator==='lt'?actual<value:actual<=value);
}
function step(state:PrototypeState,action:PrototypeInteraction):PrototypeState{
 if(!conditionPasses(state,action))return action.elseTargetId?step(state,{trigger:action.trigger,delay:action.delay,action:'navigate',targetId:action.elseTargetId,transition:action.transition,duration:action.duration}):state;
 if(action.assignment&&state.variables?.[action.assignment.variableId]!==action.assignment.value)state={...state,variables:{...state.variables,[action.assignment.variableId]:action.assignment.value}};
 if(['setVariable','scrollTo','openUrl'].includes(action.action))return state;
 const stack=overlayStack(state);
 if(action.action==='overlay'){if(stack.length>=10||stack.at(-1)===action.targetId)return state;const next=[...stack,action.targetId!];return {...state,overlays:next,overlay:next.at(-1)};}
 if(action.action==='closeOverlay'||action.action==='back'&&stack.length){const next=stack.slice(0,-1);return {...state,overlays:next,overlay:next.at(-1)};}
 if(action.action==='back'){if(!state.history.length)return state;return {...state,frame:state.history.at(-1)!,history:state.history.slice(0,-1),overlays:[],overlay:undefined};}
 if(action.targetId===state.frame&&!stack.length)return state;
 return {...state,frame:action.targetId!,history:[...state.history,state.frame].slice(-100),overlays:[],overlay:undefined};
}

/** Runtime assignments override values in every mode without modifying the design document. */
export function prototypeScene(doc:DesignDocument,state:PrototypeState):DesignDocument{
 if(!Object.keys(state.assignments||{}).length&&!Object.values(doc.nodes).some(n=>n.prototypeWidget))return doc;
 const result=structuredClone(doc);
 for(const [id,value] of Object.entries(state.assignments||{}))if(result.variables?.items[id])for(const mode of Object.keys(result.variables.items[id].values))result.variables.items[id].values[mode]=value;
 materializeVariables(result);materializePrototypeWidgets(result,state.widgetValues);return result;
}
export function prototypeStep(state:PrototypeState,action:PrototypeInteraction,doc?:DesignDocument,scopeId?:string,effect?:(action:PrototypeInteraction)=>void):PrototypeState{
 if(!doc)return step(state,action);
 const current=prototypeScene(doc,state),scope=scopeId||overlayStack(state).at(-1)||state.frame;
 const prepared={...state,variables:Object.fromEntries(Object.keys(doc.variables?.items||{}).map(id=>[id,resolveVariable(current,id,scope)]))};
 const matches=conditionPasses(prepared,action);
 if(matches&&(action.action==='scrollTo'||action.action==='openUrl'))effect?.(action);
 const next=step(prepared,action),assigned=matches?action.assignment:undefined;if(next===prepared&&!assigned)return state;
 const assignments={...state.assignments};for(const [id,value] of Object.entries(next.variables||{}))if(value!==prepared.variables?.[id])assignments[id]=value;
 if(assigned)assignments[assigned.variableId]=assigned.value;
 const result={...next,assignments},resolved=prototypeScene(doc,result),frame=overlayStack(result).at(-1)||result.frame;
 result.variables=Object.fromEntries(Object.keys(doc.variables?.items||{}).map(id=>[id,resolveVariable(resolved,id,frame)]));return result;
}
export function prototypeWidgetStep(doc:DesignDocument,state:PrototypeState,id:string,value:VariableLiteral):PrototypeState{
 const widget=doc.nodes[id]?.prototypeWidget;if(!widget||widget.disabled)return state;
 if(widget.variableId){if(!validPrototypeValue(doc,{variableId:widget.variableId,value},true))throw new Error('控件值与绑定变量不匹配');return prototypeStep(state,{trigger:'change',delay:1000,action:'setVariable',assignment:{variableId:widget.variableId,value},transition:'instant',duration:0},doc,id);}
 const next={...state,widgetValues:{...state.widgetValues,[id]:value}};const scene=prototypeScene(doc,next);if(widgetIssues(scene).length)throw new Error('控件值类型不正确');return next;
}
