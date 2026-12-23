import {applyChanges,assertDocument,diffScene,type DesignDocument} from '@design/document';
import {refreshConnectors} from './connectors';

export type Choice='local'|'remote';
export interface Collision {key:string;layer:string;field:string;base:unknown;local:unknown;remote:unknown}
const labels:Record<string,string>={x:'横坐标 X',y:'纵坐标 Y',width:'宽度',height:'高度',name:'名称',rotation:'旋转',text:'文字与样式',opacity:'不透明度',visible:'显示',children:'子图层顺序',fill:'填充',paint:'外观',stroke:'描边',exportAlias:'交付别名',interactions:'原型交互'};
export function mergePlan(base:DesignDocument,local:DesignDocument,remote:DesignDocument){
 const changes=diffScene(base,local),rows:Collision[]=[];
 function merge(choices?:ReadonlyMap<string,Choice>){
  const merged=applyChanges(remote,changes,(c,present,current)=>{
   const key=JSON.stringify(c.path),field=c.path.at(-1)!;
   if(choices){
    const choice=choices.get(key);if(!choice)throw new Error('请逐项确认所有冲突');
    return choice;
   }
   const [type,id]=c.path;
   const layer=type==='nodes'?(local.nodes[id]||remote.nodes[id]||base.nodes[id])?.name:
     type==='pages'?base.pages.find(p=>p.id===id)?.name:type==='styles'?base.styles[id]?.name:type;
   rows.push({key,layer:layer||id||'文件',field:c.path.length===2&&type==='nodes'?'整个图层':labels[field]||field,
    base:c.hadBefore?c.before:undefined,local:c.hasAfter?c.after:undefined,remote:present?current:undefined});
   return 'remote';
  });
  if(choices){
   if(Object.values(merged.nodes).some(n=>n.connector))refreshConnectors(merged);
   try{assertDocument(merged);}catch{throw new Error('所选值会破坏图层或组件关系，请调整选择。原草稿仍保留。');}
  }
  return merged;
 }
 try{merge();}catch{throw new Error('云端已删除或移动了相关结构，无法安全逐项合并。请保留本地副本再加载云端。');}
 return {rows,automatic:changes.length-rows.length,resolve:(choices:ReadonlyMap<string,Choice>)=>merge(choices)};
}
