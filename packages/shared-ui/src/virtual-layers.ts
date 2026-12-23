import {useLayoutEffect,useMemo,useRef,useState,type RefObject} from 'react';
import type {LayerRow} from '../../editor-core/src/layer-rows';

/** Fixed-height rows keep scrolling bounded while retaining focused/dragged inputs. */
export function useVirtualLayers(ref:RefObject<HTMLDivElement>,rows:LayerRow[],rowHeight:number,selectedId?:string,retained:string[]=[],enabled=true,revealRequest=0){
 const [view,setView]=useState({top:0,height:600});
 useLayoutEffect(()=>{const el=ref.current;if(!el||!enabled)return;const update=()=>setView(old=>old.top===el.scrollTop&&old.height===el.clientHeight?old:{top:el.scrollTop,height:el.clientHeight});update();el.addEventListener('scroll',update,{passive:true});const observer=new ResizeObserver(update);observer.observe(el);return()=>{observer.disconnect();el.removeEventListener('scroll',update);};},[ref,enabled]);
 const positions=useMemo(()=>new Map(rows.map((r,i)=>[r.id,i])),[rows]);
 const revealed=useRef(0),index=selectedId?positions.get(selectedId):undefined;
 useLayoutEffect(()=>{
  const el=ref.current;
  if(!enabled||!el||index===undefined)return;
  const top=index*rowHeight;
  if(revealRequest!==revealed.current||top<el.scrollTop||top+rowHeight>el.scrollTop+el.clientHeight){
   el.scrollTop=Math.max(0,top-(el.clientHeight-rowHeight)/2);
  }
  revealed.current=revealRequest;
 },[selectedId,index,rowHeight,ref,enabled,revealRequest]);
 const maxTop=Math.max(0,rows.length*rowHeight-view.height),top=Math.min(view.top,maxTop),start=Math.max(0,Math.floor(top/rowHeight)-6),end=Math.min(rows.length,Math.ceil((top+view.height)/rowHeight)+6);
 const indices=new Set<number>();for(let i=start;i<end;i++)indices.add(i);for(const id of retained){const i=positions.get(id);if(i!==undefined)indices.add(i);}
 return {height:rows.length*rowHeight,items:[...indices].sort((a,b)=>a-b).map(i=>({...rows[i],top:i*rowHeight}))};
}
