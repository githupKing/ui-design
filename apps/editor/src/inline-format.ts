import {createContext,useContext,useSyncExternalStore} from 'react';
import type {TextRun} from '@design/document';

interface InlineFormat {
  id:string;
  start:number;
  end:number;
  value:TextRun['style'];
  restore:()=>void;
  apply:(style:TextRun['style'])=>void;
}

// Scoped to one designer. A textarea selection need only update the typography controls.
export function createInlineFormat(){
  let selection:InlineFormat|undefined;
  const listeners=new Set<()=>void>();
  return {
    read:()=>selection,
    publish(next?:InlineFormat){
      if(selection===next)return;
      selection=next;
      listeners.forEach(fn=>fn());
    },
    subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
  };
}
export const InlineFormatContext=createContext<ReturnType<typeof createInlineFormat>|null>(null);
export function useInlineFormat(id:string){
  const channel=useContext(InlineFormatContext)!;
  const selection=useSyncExternalStore(channel.subscribe,channel.read);
  return selection?.id===id?selection:undefined;
}
