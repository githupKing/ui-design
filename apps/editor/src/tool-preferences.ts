import {useRef,useSyncExternalStore} from 'react';

const key='jiezhou.editor.controls.v1';
type Preferences={compatible:boolean;deep:boolean;typeFirst:boolean};
let fallback:string|undefined;
const read=()=>{try{return fallback??localStorage.getItem(key)??'';}catch{return fallback??'';}};
function subscribe(notify:()=>void){
 window.addEventListener(key,notify);
 window.addEventListener('storage',notify);
 return ()=>{window.removeEventListener(key,notify);window.removeEventListener('storage',notify);};
}
export function useToolPreferences(){
 const value=useSyncExternalStore(subscribe,read);
 let data:Partial<Preferences>|null={};
 try{if(value)data=JSON.parse(value);}catch{/* Ignore a corrupt setting. */}
 const prefs={compatible:data?.compatible===true,deep:data?.deep===true,typeFirst:data?.typeFirst===true};
 const deep=useRef(false);deep.current=prefs.deep;
 function change(patch:Partial<Preferences>){
  const next=JSON.stringify({...prefs,...patch});
  try{localStorage.setItem(key,next);fallback=undefined;}catch{fallback=next;}
  window.dispatchEvent(new Event(key));
 }
 return {...prefs,change,deepSelection:()=>deep.current};
}
