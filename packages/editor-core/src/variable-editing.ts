import {resolveVariable,defaultCollectionId,isVariableAlias,materializeVariables,variableCollection,type DesignDocument,type DesignVariable,type VariableCollection} from '@design/document';
const ensure=(doc:DesignDocument)=>doc.variables??={modes:['默认'],mode:'默认',items:{}};
export function setVariableDefinition(doc:DesignDocument,id:string,value:DesignVariable){if(doc.variables?.items[id]?.library)throw new Error('请编辑源变量，或先转为本地变量');const vars=ensure(doc);if(variableCollection(vars,value.collectionId)?.library&&vars.items[id]?.collectionId!==value.collectionId)throw new Error('请先将共享集合转为本地集合');vars.items[id]=structuredClone(value);}
export function removeVariableDefinition(doc:DesignDocument,id:string){
 const vars=doc.variables;if(!vars?.items[id])return;
 if(Object.values(vars.items).some(v=>Object.values(v.values).some(value=>isVariableAlias(value)&&value.alias===id)))throw new Error('此变量仍被其他变量引用，请先解除引用');
 materializeVariables(doc);for(const n of Object.values(doc.nodes))if(n.prototypeWidget?.variableId===id){n.prototypeWidget.value=resolveVariable(doc,id,n.id);delete n.prototypeWidget.variableId;}delete vars.items[id];for(const n of Object.values(doc.nodes))for(const [field,key] of Object.entries(n.variableBindings||{}))if(key===id)delete (n.variableBindings as Record<string,string>)[field];
}
export function setCollection(doc:DesignDocument,id:string,value:VariableCollection){
 if(id===defaultCollectionId)throw new Error('默认集合不能替换');const vars=ensure(doc);if(vars.collections?.[id]?.library)throw new Error('请先将共享集合转为本地集合');vars.collections??={};vars.collections[id]=structuredClone(value);
}
export function removeCollection(doc:DesignDocument,id:string){
 const vars=ensure(doc);if(id===defaultCollectionId)throw new Error('不能删除默认集合');
 if(Object.values(vars.items).some(v=>v.collectionId===id))throw new Error('请先移动或删除集合中的变量');
 delete vars.collections?.[id];for(const n of Object.values(doc.nodes))delete n.variableModes?.[id];
}
export function changeVariableMode(doc:DesignDocument,mode:string,create=false,collectionId=defaultCollectionId){
 const vars=ensure(doc),col=variableCollection(vars,collectionId);if(!col)throw new Error('集合不存在');
 if(create&&col.library)throw new Error('共享集合的模式需在源文件编辑');
 if(create&&!col.modes.includes(mode)){if(col.modes.length>=16)throw new Error('一个集合最多 16 个模式');for(const v of Object.values(vars.items))if((v.collectionId||defaultCollectionId)===collectionId)v.values[mode]=structuredClone(v.values[col.mode]);col.modes.push(mode);}
 if(!col.modes.includes(mode))throw new Error('模式不存在');
 if(collectionId===defaultCollectionId)vars.mode=mode;else col.mode=mode;
}
export function removeVariableMode(doc:DesignDocument,mode:string,collectionId=defaultCollectionId){
 const vars=ensure(doc),col=variableCollection(vars,collectionId);if(!col||col.modes.length===1)throw new Error('集合至少保留一个模式');
 if(col.library)throw new Error('共享集合的模式需在源文件编辑');
 if(!col.modes.includes(mode))throw new Error('模式不存在');
 col.modes.splice(col.modes.indexOf(mode),1);
 if(col.mode===mode){if(collectionId===defaultCollectionId)vars.mode=col.modes[0];else col.mode=col.modes[0];}
 for(const v of Object.values(vars.items))if((v.collectionId||defaultCollectionId)===collectionId)delete v.values[mode];
 for(const n of Object.values(doc.nodes))if(n.variableModes?.[collectionId]===mode)delete n.variableModes[collectionId];
}
export function moveVariable(doc:DesignDocument,id:string,to:string){
 const vars=ensure(doc),v=vars.items[id],target=variableCollection(vars,to);if(v?.library)throw new Error('请先将共享变量转为本地变量');if(!v||!target)throw new Error('变量或目标集合不存在');
 if(target.library&&v.collectionId!==to)throw new Error('请先将共享集合转为本地集合');const from=variableCollection(vars,v.collectionId)!;v.values=Object.fromEntries(target.modes.map(m=>[m,structuredClone(v.values[m]??v.values[from.mode])]));if(to===defaultCollectionId)delete v.collectionId;else v.collectionId=to;
}
