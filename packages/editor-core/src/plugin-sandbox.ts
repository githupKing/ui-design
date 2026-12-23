// Untrusted source runs in a dedicated worker inside an opaque-origin iframe.
// The parent only exposes an explicit message API; never pass auth or asset URLs.
function sandboxBootstrap(){
 let worker:Worker|undefined,channel='',started=false,count=0;
 const parentWindow=parent;
 addEventListener('message',event=>{
  if(event.source!==parentWindow)return;
  const data=event.data;
  if(data?.kind==='init'&&!started){
   started=true;channel=data.channel;
   // Older single-file plugins are classic scripts. Their globals live only in
   // this disposable worker. Never expose the iframe's window to the worker.
   const bootstrap=(data.classic?'self.window=self;':'"use strict";')+`let seq=0;const pending=new Map();const send=postMessage.bind(self);addEventListener("unhandledrejection",event=>{event.preventDefault();send({error:String(event.reason?.message||event.reason||"插件异步操作失败").slice(0,1000)});});const ui={onmessage:null,postMessage:data=>send({kind:'uiMessage',data})};onmessage=e=>{if(e.data?.kind==='uiMessage'){try{if(typeof ui.onmessage==='function')ui.onmessage(e.data.data);}catch(error){send({error:String(error?.message||error).slice(0,1000)});}return;}const p=pending.get(e.data?.id);if(p){pending.delete(e.data.id);e.data.error?p.reject(new Error(e.data.error)):p.resolve(e.data.value);}};const call=(method,arg)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});send({id,method,arg});});const jiezhou=Object.freeze({getSelection:()=>call('getSelection'),getDocument:()=>call('getDocument'),getNode:id=>call('getNode',id),getPages:()=>call('getPages'),getStyles:()=>call('getStyles'),getVariables:()=>call('getVariables'),createVariableCollection:v=>call('createVariableCollection',v),setVariableMode:v=>call('setVariableMode',v),createVariable:v=>call('createVariable',v),updateVariable:v=>call('updateVariable',v),bindVariable:v=>call('bindVariable',v),createNode:v=>call('createNode',v),deleteNodes:v=>call('deleteNodes',v),updateNodes:v=>call('updateNodes',v),saveStyle:v=>call('saveStyle',v),applyStyle:v=>call('applyStyle',v),exportNode:v=>call('exportNode',v),showUI:html=>call('showUI',html),ui,notify:v=>call('notify',v),result:v=>call('result',v)});const figmaUI={postMessage:data=>jiezhou.ui.postMessage(data)};Object.defineProperty(figmaUI,'onmessage',{get:()=>jiezhou.ui.onmessage,set:handler=>{jiezhou.ui.onmessage=handler;}});const figma=Object.freeze({showUI:html=>jiezhou.showUI(html),notify:message=>jiezhou.notify(message),closePlugin:message=>jiezhou.result(message??null),getNodeByIdAsync:id=>jiezhou.getNode(id),getLocalPaintStylesAsync:()=>jiezhou.getStyles(),getLocalTextStylesAsync:()=>jiezhou.getStyles(),getVariablesAsync:()=>jiezhou.getVariables(),exportAsync:async(node,settings)=>{const format=String(settings?.format||'PNG').toUpperCase();return jiezhou.exportNode({id:typeof node==='string'?node:node?.id,format});},ui:Object.freeze(figmaUI)});(async()=>{\n`+data.source+`\n})().then(()=>send({done:true}),e=>send({error:String(e?.message||e).slice(0,1000)}));`;
   const url=URL.createObjectURL(new Blob([bootstrap],{type:'text/javascript'}));
   worker=new Worker(url);
   // WebKit may resolve a blob URL only after the Worker constructor returns.
   worker.addEventListener('message',()=>URL.revokeObjectURL(url),{once:true});
   worker.onmessage=e=>{if(++count>(data.compat?1500:150)){worker?.terminate();parentWindow.postMessage({channel,kind:'error',error:'插件消息过多'},'*');return;}try{if(data.compat&&e.data?.kind==='uiMessage'){
      // Do not expand binary exports to a JSON object with one key per byte.
      let budget=12*1024*1024,items=50000;
      JSON.stringify(e.data,(_,v)=>{
        if(--items<0||budget<0)throw new Error();
        if(ArrayBuffer.isView(v)||v instanceof ArrayBuffer){budget-=v.byteLength;return null;}
        budget-=typeof v==='string'?v.length*2:8;return v;
      });
      if(budget<0)throw new Error();
    }else if(JSON.stringify(e.data).length>(data.compat?1024:256)*1024)throw new Error();parentWindow.postMessage({channel,kind:'worker',data:e.data},'*');}catch{worker?.terminate();parentWindow.postMessage({channel,kind:'error',error:'插件消息过大或无法解析'},'*');}};
   worker.onerror=event=>{URL.revokeObjectURL(url);parentWindow.postMessage({channel,kind:'error',error:event.message||'插件执行失败，请检查源码'},'*');worker?.terminate();};
  }else if(started&&data?.channel===channel&&(data.kind==='reply'||data.kind==='uiMessage'))worker?.postMessage(data.kind==='uiMessage'?{kind:'uiMessage',data:data.data}:data.data);
 });
 parentWindow.postMessage({kind:'ready'},'*');
}
export function runPluginSandbox(source:string,request:(method:string,arg:unknown)=>unknown,signal?:AbortSignal,timeoutMs=10000,options:{compat?:boolean;classic?:boolean;onReady?:(sendUIMessage:(data:unknown)=>void)=>void;onUIMessage?:(data:unknown)=>void}={}):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new Error('已停止插件'));return;}
  if(new TextEncoder().encode(source).length>(options.compat?5*1024*1024:128*1024)){reject(new Error('插件源码过大'));return;}
  const randomID=()=>{if(typeof crypto.randomUUID==='function')return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');};
  const frame=document.createElement('iframe'),channel=randomID(),nonce=randomID();
  frame.hidden=true;frame.title='插件隔离运行';frame.sandbox.add('allow-scripts');frame.referrerPolicy='no-referrer';
  frame.srcdoc=`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; connect-src 'none'; img-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'"><script nonce="${nonce}">(${sandboxBootstrap.toString()})()<\/script>`;
  let done=false,started=false,count=0;const seen=new Set<number>();
  const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);removeEventListener('message',message);signal?.removeEventListener('abort',stop);frame.remove();error?reject(error):resolve();};
  const stop=()=>finish(new Error('已停止插件，未提交修改'));
  const timer=setTimeout(()=>finish(new Error('插件运行超时，未提交修改')),Math.min(options.compat?900000:10000,Math.max(100,timeoutMs)));
  const message=(event:MessageEvent)=>{
   if(event.source!==frame.contentWindow||done)return;const value=event.data;
   if(value?.kind==='ready'&&!started){started=true;frame.contentWindow!.postMessage({kind:'init',channel,source,compat:!!options.compat,classic:!!options.classic},'*');options.onReady?.(data=>frame.contentWindow?.postMessage({channel,kind:'uiMessage',data},'*'));return;}
   if(value?.channel!==channel)return;
   if(++count>(options.compat?1500:150)){finish(new Error('插件请求过多'));return;}
   if(value.kind==='error'){finish(new Error(String(value.error).slice(0,1000)));return;}
   const data=value.data;if(value.kind!=='worker'||!data)return;
   if(data.kind==='uiMessage'){options.onUIMessage?.(data.data);return;}
   if(data.error){finish(new Error(String(data.error).slice(0,1000)));return;}
   if(data.done){finish();return;}
   if(!Number.isSafeInteger(data.id)||seen.has(data.id)||typeof data.method!=='string'){finish(new Error('插件消息无效'));return;}seen.add(data.id);
   const reply=(payload:Record<string,unknown>)=>{if(!done)frame.contentWindow?.postMessage({channel,kind:'reply',data:{id:data.id,...payload}},'*');};
   try{
    const result=request(data.method,data.arg);
    if(result&&typeof (result as {then?:unknown}).then==='function')(result as Promise<unknown>).then(value=>reply({value}),error=>reply({error:error instanceof Error?error.message:'操作失败'}));
    else reply({value:result});
   }catch(e){reply({error:e instanceof Error?e.message:'操作失败'});}
  };
  addEventListener('message',message);signal?.addEventListener('abort',stop,{once:true});document.body.append(frame);
 });
}
