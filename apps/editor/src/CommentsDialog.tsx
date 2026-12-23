import {useEffect,useMemo,useRef,useState} from 'react';
import {createApiClient,newRequestId,type CommentThreadInfo,type CommentsResp,type MembersResp,type MemberInfo} from '@design/api-client';
import {commentPosition,type CommentAnchor} from '@design/editor-core';
import type {DesignDocument} from '@design/document';
import type {EditorBridge} from '@design/shared-ui';
import {useAreaPick} from './ReviewArea';
import {Modal} from './Modal';
import styles from './comments.module.css';
export type {CommentAnchor} from '@design/editor-core';
interface Draft {content:string;mentions:string[];region?:CommentAnchor}
interface View {proof:boolean;resolved:boolean;page:number;focus?:string}
const empty:Draft={content:'',mentions:[]};
const listKey=(v:View)=>[v.proof,v.resolved,v.page].join('/');
export function CommentsDialog({bridge,fileId,scene,anchor,role,locate,close,threadId,changed}:{bridge:EditorBridge;fileId:string;scene:DesignDocument;anchor:CommentAnchor;role:string;threadId?:string;changed?:()=>void;close:()=>void;locate?:(anchor:CommentAnchor)=>void}){
 const api=useMemo(()=>createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),[bridge]);
 const [data,setData]=useState<CommentsResp>({items:[],total:0}),[members,setMembers]=useState<MemberInfo[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,reload]=useState(0);
 const [view,setView]=useState<View>({proof:false,resolved:false,page:1,focus:threadId});
 const {proof,resolved,page,focus}=view;
 const picking=useAreaPick(),opening=useRef(threadId);
 const body=useRef<HTMLTextAreaElement>(null),user=bridge.getUserId?.();
 // Composer contents belong to a thread (or one lane's new topic), never to
 // the visible textarea. Switching filters must not silently retarget a reply.
 const views=useRef(new Map<boolean,View>());
 const [targets,setTargets]=useState<Record<string,string|undefined>>({});
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const pending=useRef(new Map<string,{signature:string;id:string;threadId:string}>());
 const target=targets[listKey(view)];
 const reply=data.items.find(t=>t.id===target&&!t.resolved&&!!t.proofread===proof);
 const key=target?'reply/'+target:'new/'+proof;
 const {content,mentions,region}=drafts[key]||empty;
 const waiting=!!(target&&!reply||focus&&!data.items.some(t=>t.id===focus));
 function edit(patch:Partial<Draft>,id=key){
   setDrafts(old=>({...old,[id]:{...old[id]||empty,...patch}}));
 }
 function setTarget(id?:string,at=view){
   setTargets(old=>({...old,[listKey(at)]:id}));
 }
 function navigate(next:View){
   opening.current=undefined;
   setError('');
   setData({items:[],total:0});
   setView(next);
   reload(n=>n+1);
 }
 function lane(next:boolean){
   if(proof===next)return;
   views.current.set(proof,view);
   navigate(views.current.get(next)||{proof:next,page:1,resolved:false});
 }
 function newTopic(area?:CommentAnchor){
   const next={proof,page:1,resolved:false};
   setTarget(undefined,next);
   if(area)edit({region:area},'new/'+proof);
   navigate(next);
 }
 useEffect(()=>{const abort=new AbortController();api.request<MembersResp>(`/files/${fileId}/members`,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])}).then(r=>setMembers(r.items)).catch(e=>{if(!abort.signal.aborted)setError(e.message);});return()=>abort.abort();},[api,fileId]);
 useEffect(()=>{
   const abort=new AbortController();
   let timer:ReturnType<typeof setTimeout>;
   async function refresh(){
     try{
       const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(15000)]);
       const r=focus?{items:[await api.request<CommentThreadInfo>(`/files/${fileId}/comment-threads/${focus}`,{signal})],total:1}
         :await api.request<CommentsResp>(`/files/${fileId}/comments?resolved=${resolved}&proofread=${proof}&page=${page}`,{signal});
       if(abort.signal.aborted)return;
       setData(r);
       if(focus){
         const thread=r.items[0],next={...view,proof:!!thread.proofread,resolved:thread.resolved};
         if(next.proof!==proof||next.resolved!==resolved)setView(next);
         if(opening.current===focus||next.resolved!==resolved){
           setTarget(thread.resolved?undefined:thread.id,next);
           opening.current=undefined;
         }
       }
       setError('');
     }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'评论加载失败');}
     if(!abort.signal.aborted)timer=setTimeout(refresh,8000);
   }
   void refresh();
   return ()=>{abort.abort();clearTimeout(timer);};
 },[api,fileId,revision,view]);
 async function perform(task:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await task();reload(v=>v+1);changed?.();}catch(e){setError(e instanceof Error?e.message:'评论操作失败');}finally{setBusy(false);}}
 async function send(){
   if(waiting||!content.trim())return;
   await perform(async()=>{
     const position=reply||region||commentPosition(scene,anchor);
     const value={content:content.trim(),mentions,pageId:position.pageId,nodeId:position.nodeId,x:position.x,y:position.y,
       ...(!reply?{proofread:proof,areaWidth:position.areaWidth,areaHeight:position.areaHeight}:{})};
     const signature=JSON.stringify(value);
     let request=pending.current.get(key);
     if(request?.signature!==signature){
       request={signature,id:newRequestId(),threadId:reply?.id||newRequestId()};
       pending.current.set(key,request);
     }
     await api.request(`/files/${fileId}/comments`,{method:'POST',body:JSON.stringify({...value,id:request.id,threadId:request.threadId})});
     pending.current.delete(key);
     setDrafts(old=>{const next={...old};delete next[key];return next;});
     if(!reply)setView({proof,resolved:false,page:1});
   });
 }
 if(picking?.active)return null;
 const label=(a:CommentAnchor)=>a.areaWidth&&a.areaHeight?'区域 '+Math.round(a.areaWidth)+' × '+Math.round(a.areaHeight):a.nodeId?scene.nodes[a.nodeId]?.name||'原图层已删除':scene.pages.find(p=>p.id===a.pageId)?.name||'原页面已删除';
 return <Modal label="评论协作" close={()=>{if(!busy)close();}}><header><div><h2>评论协作</h2><p>在页面、图层或框选区域上讨论和校对。</p></div><button aria-label="关闭评论" disabled={busy} onClick={close}>×</button></header>
 <div className={styles.lanes}>
 <button disabled={busy} aria-pressed={!proof} onClick={()=>lane(false)}>讨论</button>
 <button disabled={busy} aria-pressed={proof} onClick={()=>lane(true)}>校对</button>
 {picking&&<button disabled={busy} onClick={()=>picking.start(a=>{if(a)newTopic(a);})}>{region?'重新框选':'框选区域'}</button>}
 </div>
 <div className={styles.filters}>
   {focus&&<button disabled={busy} onClick={()=>navigate({...view,focus:undefined})}>全部话题</button>}
   <button disabled={busy} aria-pressed={!resolved&&!focus} onClick={()=>navigate({proof,resolved:false,page:1})}>{proof?'待校对':'待处理'}</button>
   <button disabled={busy} aria-pressed={resolved} onClick={()=>navigate({proof,resolved:true,page:1})}>{proof?'已校对':'已解决'}</button>
   <button disabled={busy} onClick={()=>reload(v=>v+1)}>刷新</button>
 </div>
 {error&&<p role="alert">{error}</p>}
 <div className={styles.threads}>
   {data.items.map(t=><article key={t.id}>
     <header>
       <strong>{label(t)}</strong>
       {locate&&<button disabled={busy} onClick={()=>{
         const point=commentPosition(scene,t);
         locate({...point,x:point.x+(point.areaWidth||0)/2,y:point.y+(point.areaHeight||0)/2});
         close();
       }}>定位</button>}
       {(role!=='viewer'||t.authorId===user)&&<button disabled={busy} onClick={()=>void perform(async()=>{
         await api.request(`/files/${fileId}/comment-threads/${t.id}`,{method:'PATCH',body:JSON.stringify({resolved:!t.resolved})});
         if(!focus&&target===t.id)setTarget();
       })}>{t.proofread?(t.resolved?'重新校对':'标为已校对'):(t.resolved?'重新打开':'标为解决')}</button>}
     </header>
     {t.messages.map(m=><div className={styles.message} key={m.id}>
       <div><strong>{m.author}</strong><time>{new Date(m.createdAt).toLocaleString()}</time>
         {(m.authorId===user||role==='owner')&&<button disabled={busy} aria-label={'删除 '+m.author+' 的评论'} onClick={()=>void perform(async()=>{
           await api.request(`/files/${fileId}/comments/${m.id}`,{method:'DELETE'});
           if(t.messages.length===1){
             if(target===t.id)setTarget();
             if(focus===t.id)navigate({...view,focus:undefined});
           }
         })}>删除</button>}
       </div>
       <p>{m.content}</p>
       {m.mentions.length>0&&<small>{m.mentions.map(id=>'@'+(members.find(m=>m.userId===id)?.displayName||'原成员')).join(' ')}</small>}
     </div>)}
     {!t.resolved&&<button disabled={busy} onClick={()=>{setTarget(t.id);requestAnimationFrame(()=>body.current?.focus());}}>回复此话题</button>}
   </article>)}
   {!data.items.length&&<p>{proof?(resolved?'暂无已校对记录。':'暂无待校对项。'):(resolved?'暂无已解决评论。':'暂无待处理评论。')}</p>}
 </div>
 <div className={styles.filters}>
   <button disabled={busy||!!focus||page===1} onClick={()=>navigate({...view,page:page-1})}>上一页</button>
   <span>{page} / {Math.max(1,Math.ceil(data.total/20))}</span>
   <button disabled={busy||!!focus||page*20>=data.total} onClick={()=>navigate({...view,page:page+1})}>下一页</button>
 </div>
 <form className={styles.compose} onSubmit={e=>{e.preventDefault();void send();}}>
   <strong>{waiting?'回复对象暂不可用':(reply?'回复 · ':proof?'新校对 · ':'新话题 · ')+label(reply||region||anchor)}</strong>
   {target&&<button type="button" disabled={busy} onClick={()=>newTopic()}>改为新话题</button>}
   <textarea key={key} ref={body} aria-label="评论内容" disabled={busy||waiting} required maxLength={2000} placeholder="写下建议或问题…" value={content} onChange={e=>edit({content:e.target.value})}/>
   <details key={'mentions/'+key}><summary>提及成员 ({mentions.length})</summary>
     <div className={styles.mentions}>{members.filter(m=>m.userId!==user).map(m=>
       <label key={m.userId}><input type="checkbox" checked={mentions.includes(m.userId)}
         disabled={busy||waiting||(!mentions.includes(m.userId)&&mentions.length>=20)}
         onChange={e=>edit({mentions:e.target.checked?[...mentions,m.userId]:mentions.filter(id=>id!==m.userId)})}/>@{m.displayName}</label>)}
     </div>
   </details>
   <button type="submit" disabled={busy||waiting||!content.trim()}>{busy?'正在发送…':proof&&!reply?'发起校对':'发送评论'}</button>
 </form></Modal>;
}
