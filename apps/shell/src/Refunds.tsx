import {useEffect,useRef,useState} from 'react';
import {createApiClient,newRequestId,type OrderInfo,type RefundInfo} from '@design/api-client';
import styles from './shell.module.css';

export const refundStatus:Record<string,string>={requested:'退款待审批',approved:'退款已批准，等待处理',processing:'退款处理中',succeeded:'已全额退款',rejected:'退款申请未通过',needs_review:'退款需管理员核对'};
const date=(s:string)=>s?new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'—';
const money=(n:number)=>'¥'+(n/100).toFixed(2);
const api=()=>createApiClient('/api/v1',{kind:'owner',token:()=>sessionStorage.getItem('design.accessToken')});
function RefundRecord({item}:{item:RefundInfo}){
 return <div><strong>{refundStatus[item.status]||item.status} · {money(item.amount)}</strong><p>申请原因：{item.reason}</p>{item.decisionNote&&<p>处理说明：{item.decisionNote}</p>}<small>申请于 {date(item.createdAt)}{item.decidedAt&&` · ${item.actorName} 于 ${date(item.decidedAt)} 处理`}{item.completedAt&&` · 退款确认于 ${date(item.completedAt)}`}</small></div>;
}
export function RefundRequest({order,onChanged}:{order:OrderInfo;onChanged:()=>void}){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef<{reason:string;key:string}>(),working=useRef(false),dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const before=document.activeElement as HTMLElement|null,root=dialog.current!;const controls=()=>Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled)'));controls()[0]?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!working.current){e.preventDefault();setOpen(false);}if(e.key==='Tab'){const items=controls(),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}};root.addEventListener('keydown',key);return()=>{root.removeEventListener('keydown',key);if(before?.isConnected)before.focus();};},[open]);
 const eligible=['paid','review'].includes(order.status)||(order.status==='resolved'&&order.resolution.action==='grant');
 const active=order.refund?.id&&order.refund.status!=='rejected';
 async function submit(){
  if(working.current||!confirmed)return;working.current=true;setBusy(true);setError('');
  try{const value=reason.trim();if(pending.current?.reason!==value)pending.current={reason:value,key:newRequestId()};await api().request(`/billing/orders/${order.id}/refunds`,{method:'POST',body:JSON.stringify({reason:value,clientRequestId:pending.current.key})});pending.current=undefined;setOpen(false);setReason('');setConfirmed(false);onChanged();}catch(e){setError((e as Error).message);}finally{working.current=false;setBusy(false);}
 }
 return <>{order.refund?.id&&<details><summary>{refundStatus[order.refund.status]}</summary><RefundRecord item={order.refund}/></details>}{eligible&&!active&&<button onClick={()=>{setOpen(true);setError('');}}>申请全额退款</button>}{open&&<div ref={dialog} role="dialog" aria-modal="true" aria-label="申请全额退款" className={styles.refundDialog}><div className={styles.refundDialogContent}><h2>申请全额退款 · {money(order.amount)}</h2><p>订单 {order.id}</p><p>管理员审核通过后向支付宝退款。退款确认完成后，按剩余未退款订单重算套餐和到期时间，已有团队、文件与协作保留。</p><form onSubmit={e=>{e.preventDefault();void submit();}}><label>退款原因<textarea aria-label="退款原因" autoFocus required minLength={5} maxLength={1000} rows={4} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label><label className={styles.confirmChoice}><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>我已了解退款后套餐权益会重新计算</label>{error&&<p role="alert">{error}</p>}<div className={styles.actions}><button type="button" disabled={busy} onClick={()=>setOpen(false)}>取消</button><button className={styles.primaryButton} disabled={busy||!confirmed||Array.from(reason.trim()).length<5}>提交退款申请</button></div></form></div></div>}</>;
}

