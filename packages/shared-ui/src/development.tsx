import {createContext,useContext,useMemo,useState} from 'react';
import type {DesignDocument,DevelopmentStatus,DevelopmentUpdate} from '@design/document';
import {isLocked} from '@design/editor-core';
import {developmentLabels,matchesDevelopment,selectionContainers,type DevelopmentItem,type StatusFilter} from '../../editor-core/src/handoff';
import styles from './development.module.css';
export type UpdateDevelopment=(ids:string[],update:DevelopmentUpdate)=>void;
export interface DeliveryContextValue {
 members?:{userId:string;displayName:string;role:string}[];userId?:string;version?:number;error?:string;
 states?:Record<string,{changed:boolean;baselineVersion:number;seenVersion:number;baselineAvailable:boolean}>;
 compare?:(from:number,to:number,nodeId?:string)=>void;
}
export const DeliveryContext=createContext<DeliveryContextValue>({});
export const deliveryToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function DevelopmentBadge({status}:{status?:DevelopmentStatus}){return <span className={`${styles.badge} ${styles[status==='in_progress'?'progress':status||'none']}`}><i/>{developmentLabels[status||'none']}</span>;}
export function DevelopmentPanel({doc,selection,update}:{doc:DesignDocument;selection:string[];update?:UpdateDevelopment}){
 const delivery=useContext(DeliveryContext),ids=selectionContainers(doc,selection),states=new Set(ids.map(id=>doc.nodes[id].developmentStatus||'none'));
 if(!ids.length)return null;
 const mixed=states.size>1,value=mixed?'mixed':[...states][0],locked=ids.some(id=>isLocked(doc,id)),nodes=ids.map(id=>doc.nodes[id]);
 const assignees=new Set(nodes.map(n=>n.developmentAssignee||'')),dates=new Set(nodes.map(n=>n.developmentDueDate||'')),assignee=assignees.size>1?'mixed':[...assignees][0],due=dates.size>1?'':[...dates][0];
 const person=delivery.members?.find(m=>m.userId===assignee),info=ids.length===1?delivery.states?.[ids[0]]:undefined,overdue=!!due&&due<deliveryToday()&&value!=='done';
 return <section className={styles.panel} aria-label="容器开发状态"><div className={styles.heading}><strong>开发状态</strong>{!mixed&&<DevelopmentBadge status={value==='none'?undefined:value as DevelopmentStatus}/>}</div><p title={nodes.map(n=>n.name).join('、')}>{ids.length===1?nodes[0].name:`已选 ${ids.length} 个容器`}</p>
 {update?<select aria-label="设置开发状态" disabled={locked} value={value} onChange={e=>update(ids,{status:e.target.value==='none'?null:e.target.value as DevelopmentStatus})}>{mixed&&<option value="mixed" disabled>多个状态</option>}{Object.entries(developmentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>:<small>开发状态由有编辑权限的成员维护。</small>}
 <label className={styles.field}>负责人{update&&delivery.members?<select aria-label="交付负责人" value={assignee} disabled={locked} onChange={e=>update(ids,{assigneeId:e.target.value||null})}><option value="">未分配</option>{assignee==='mixed'?<option value="mixed" disabled>多位负责人</option>:assignee&&!person?<option value={assignee} disabled>已离开文件的成员</option>:null}{delivery.members.map(m=><option key={m.userId} value={m.userId}>{m.displayName}{m.userId===delivery.userId?'（我）':''}</option>)}</select>:<span>{assignee==='mixed'?'多位负责人':person?.displayName||(assignee?'已指定负责人':'未分配')}{update&&!delivery.members&&<small>保存到云端后可指定文件成员。</small>}</span>}</label>
 <label className={styles.field}>截止日期{update?<input aria-label="交付截止日期" type="date" value={due} disabled={locked} onBlur={e=>{if(e.currentTarget.value!==due)update(ids,{dueDate:e.currentTarget.value||null});}} onChange={e=>update(ids,{dueDate:e.target.value||null})}/>:<span>{dates.size>1?'多个截止日期':due||'未设置'}</span>}{dates.size>1&&update&&<small>所选容器日期不同，设置后将统一更新。</small>}{overdue&&<small className={styles.overdue}>已超过截止日期</small>}</label>
 {locked&&update&&<small>解锁容器或父图层后可修改交付信息。</small>}
 {info?.baselineVersion? <div className={styles.baseline}><span>交付版本 v{info.baselineVersion}</span>{info.changed?<><strong>交付后有设计变更</strong>{delivery.compare&&info.baselineAvailable?<button onClick={()=>delivery.compare!(info.baselineVersion,delivery.version||info.seenVersion,ids[0])}>查看交付前后差异</button>:!info.baselineAvailable?<small>原版本已按历史保留规则清理；可给关键版本命名以长期保留。</small>:null}{update&&<button disabled={locked} onClick={()=>update(ids,{confirm:true})}>确认当前设计为交付版本</button>}</>:<small>设计与已确认的交付版本一致。</small>}</div>:null}
 {delivery.error&&<small role="status">{delivery.error}</small>}</section>;
}
export function DevelopmentList({items,selected,locate}:{items:DevelopmentItem[];selected:string[];locate:(id:string)=>void}){
 const delivery=useContext(DeliveryContext),[filter,setFilter]=useState<StatusFilter>('marked'),[page,setPage]=useState(0),[mine,setMine]=useState(false),[changes,setChanges]=useState(false);
 const filtered=useMemo(()=>items.filter(item=>matchesDevelopment(item.status,filter)&&(!mine||item.assigneeId===delivery.userId)&&(!changes||delivery.states?.[item.id]?.changed)),[items,filter,mine,changes,delivery]);
 const last=Math.max(0,Math.ceil(filtered.length/20)-1),current=Math.min(page,last),shown=filtered.slice(current*20,current*20+20),today=deliveryToday();
 return <section className={styles.list} aria-label="开发状态列表"><div className={styles.heading}><strong>开发状态</strong><small>{items.filter(i=>i.status).length} 个已标记</small></div><select aria-label="筛选开发状态" value={filter} onChange={e=>{setFilter(e.target.value as StatusFilter);setPage(0);}}><option value="marked">所有已标记</option><option value="all">所有容器</option>{Object.entries(developmentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
 {(delivery.userId||delivery.states)&&<div className={styles.quickFilters}>{delivery.userId&&<label><input aria-label="只看我负责" type="checkbox" checked={mine} onChange={e=>{setMine(e.target.checked);setFilter('all');setPage(0);}}/>我负责</label>}{delivery.states&&<label><input aria-label="只看交付变更" type="checkbox" checked={changes} onChange={e=>{setChanges(e.target.checked);setFilter('all');setPage(0);}}/>有变更</label>}</div>}
 <div className={styles.items}>{shown.map(item=><button key={item.id} title={item.path+(item.hidden?'（已隐藏）':'')} aria-label={'定位状态容器 '+item.name} aria-pressed={selected.includes(item.id)} onClick={()=>locate(item.id)}><span>{item.name}{item.hidden?' · 隐藏':''}{delivery.states?.[item.id]?.changed&&<em>有变更</em>}{item.dueDate&&item.dueDate<today&&item.status!=='done'&&<em>已逾期</em>}</span><DevelopmentBadge status={item.status}/></button>)}{!shown.length&&<p className={styles.empty}>没有符合条件的容器。选择画板或容器可查看开发状态。</p>}</div>{last>0&&<div className={styles.pager}><button disabled={current===0} onClick={()=>setPage(current-1)}>上一页</button><span>{current+1} / {last+1}</span><button disabled={current===last} onClick={()=>setPage(current+1)}>下一页</button></div>}</section>;
}
