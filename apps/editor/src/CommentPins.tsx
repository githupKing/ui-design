import {ReviewArea,regionStyle,useAreaPick} from './ReviewArea';
import {useEffect,useMemo,useState} from 'react';
import {createApiClient,type CommentPinInfo,type CommentPinsResp} from '@design/api-client';
import {commentPosition} from '@design/editor-core';
import type {DesignDocument} from '@design/document';
import type {EditorBridge} from '@design/shared-ui';
import styles from './comments.module.css';

export function useCommentPins(bridge:EditorBridge,fileId:string,enabled:boolean) {
  const api=useMemo(()=>createApiClient(bridge.apiBase,{kind:'owner',token:bridge.getAccessToken}),[bridge]);
  const [items,setItems]=useState<CommentPinInfo[]>([]),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!enabled){setItems([]);setError('');return;}
    const abort=new AbortController();let timer:ReturnType<typeof setTimeout>;
    async function read(){try{const r=await api.request<CommentPinsResp>(`/files/${fileId}/comment-pins`,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])});if(!abort.signal.aborted){setItems(r.items);setError('');}}catch(e){if(!abort.signal.aborted){setItems([]);setError(e instanceof Error?e.message:'评论标记加载失败');}}if(!abort.signal.aborted)timer=setTimeout(()=>void read(),8000);}
    void read();return()=>{abort.abort();clearTimeout(timer);};
  },[api,fileId,enabled,revision]);
  return {items,error,refresh:()=>setRevision(v=>v+1)};
}

export function CommentPins({scene,pageId,items,project,open}:{scene:DesignDocument;pageId:string;items:CommentPinInfo[];project?:(p:{x:number;y:number})=>{x:number;y:number};open:(id:string)=>void}) {
  const pick=useAreaPick();
  const [expanded,setExpanded]=useState('');
  const groups=new Map<string,{x:number;y:number;items:{pin:CommentPinInfo;number:number}[]}>();
  if(project)items.forEach((pin,i)=>{const anchor=commentPosition(scene,pin);if(anchor.pageId!==pageId)return;const p=project(anchor),key=pin.nodeId&&scene.nodes[pin.nodeId]?pin.nodeId:`${Math.round(p.x/20)}:${Math.round(p.y/20)}`;const group=groups.get(key)||{...p,items:[]};group.items.push({pin,number:i+1});groups.set(key,group);});
  return <>{pick?.active&&project&&<ReviewArea project={project} pageId={pageId}/>}<div className={styles.pins} aria-label="画布待处理评论">
  {project&&items.map(a=>a.pageId===pageId&&a.areaWidth&&a.areaHeight?<div key={a.id} data-proof={!!a.proofread} aria-label={a.proofread?'校对区域':'评论区域'} className={styles.region} style={regionStyle(a,project)}/>:null)}{[...groups].map(([key,g])=><div className={styles.pinGroup} key={key} style={{left:g.x,top:g.y}}><button className={styles.pin} data-proof={g.items.some(t=>t.pin.proofread)} aria-label={g.items.length===1?`打开评论 ${g.items[0].number}`:`打开此处 ${g.items.length} 个话题`} title={`${g.items.length} 个话题 · ${g.items.reduce((n,t)=>n+t.pin.count,0)} 条评论`} aria-expanded={g.items.length>1?expanded===key:undefined} onClick={()=>g.items.length===1?open(g.items[0].pin.id):setExpanded(expanded===key?'':key)}>{g.items.length===1?g.items[0].number:g.items.length+'+'}</button>{expanded===key&&g.items.length>1&&<div className={styles.pinMenu}>{g.items.map(t=><button key={t.pin.id} onClick={()=>{setExpanded('');open(t.pin.id);}}>话题 {t.number} · {t.pin.count} 条评论</button>)}<button onClick={()=>setExpanded('')}>收起</button></div>}</div>)}</div></>;
}
