import type {DesignDocument,ExportSetting} from '@design/document';
import {exportPlan,pixelSize,type ExportTarget} from './export-plan';
export type ExportRule=ExportSetting;
type ExportGroup={target:ExportTarget;rules:ExportRule[]};
const maxArchiveFiles=256;
export type ResourceBatch<T extends ExportGroup=ExportGroup>={groups:T[];count:number;directory:string;archive:string};

/** Preserve each asset's variants together. Plan only the requested archive when rendering. */
export function resourceBatches<T extends ExportGroup>(groups:T[]):ResourceBatch<T>[]{
  const empty=():ResourceBatch<T>=>({groups:[],count:0,directory:'',archive:'设计资源-切图.zip'});
  let batch=empty();
  const batches=[batch];
  for(const group of groups){
    if(batch.count+group.rules.length>maxArchiveFiles&&batch.count){
      batch=empty();
      batches.push(batch);
    }
    batch.groups.push(group);
    batch.count+=group.rules.length;
  }
  if(batches.length>1)batches.forEach((b,i)=>{
    // Keep aliases intact even if the user extracts all archives in one directory.
    const part='part-'+String(i+1).padStart(2,'0');
    b.directory=part+'/';
    b.archive='设计资源-切图-'+part+'.zip';
  });
  return batches;
}

export function resourceBatchJobs(doc:DesignDocument,batch:ResourceBatch){
  const jobs=configuredExportJobs(doc,batch.groups);
  return batch.directory?jobs.map(job=>({...job,name:batch.directory+job.name})):jobs;
}
const safeName=(name:string)=>name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'未命名设计';
export function exportFilename(name:string,rule:ExportRule){
  if(rule.suffix.length>40||/[\\/\u0000-\u001f]/.test(rule.suffix))throw new Error('文件后缀最多 40 字，不能包含斜杠或控制字符');
  return safeName(name)+rule.suffix+'.'+rule.format.toLowerCase();
}
/** Give same-name assets stable distinct names while rejecting ambiguous presets. */
export function exportJobs(doc:DesignDocument,targets:ExportTarget[],rules:ExportRule[]){
  return configuredExportJobs(doc,targets.map(target=>({target,rules})));
}
export function configuredExportJobs(doc:DesignDocument,groups:ExportGroup[]){
  if(!groups.length||groups.some(g=>!g.rules.length||g.rules.length>8)||groups.reduce((n,g)=>n+g.rules.length,0)>maxArchiveFiles)throw new Error('每项最多 8 组配置，一次最多导出 256 个文件');
  const bases=new Set<string>(),names=new Set<string>();
  return groups.flatMap(({target,rules})=>{
    const plan=exportPlan(doc,target),base=safeName(plan.name),localNames=new Set<string>();
    for(const rule of rules){
      if(!['PNG','JPG','WEBP','SVG','PDF'].includes(rule.format)||![.5,1,1.5,2,3,4].includes(rule.scale))throw new Error('导出格式或倍率无效');
      pixelSize(plan.bounds,rule.format==='SVG'?1:rule.scale);
      const key=exportFilename(base,rule).toLowerCase();if(localNames.has(key))throw new Error('文件名重复，请为配置设置不同后缀');localNames.add(key);
    }
    let name=base,index=1;
    while(bases.has(name.toLowerCase())||rules.some(rule=>names.has(exportFilename(name,rule).toLowerCase())))name=base.slice(0,70)+'-'+(++index);
    bases.add(name.toLowerCase());
    return rules.map(rule=>{
      const filename=exportFilename(name,rule);names.add(filename.toLowerCase());
      return {target,rule,name:filename};
    });
  });
}
