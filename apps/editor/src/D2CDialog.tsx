import {useState} from 'react';
import type {DesignDocument} from '@design/document';
import {exportArchive} from '@design/renderer-konva';
import {generateReactProject,type D2CReport} from '../../../packages/editor-core/src/d2c';
import {downloadURL,type LocalAssets} from './assets';
import {Modal} from './Modal';

export function D2CDialog({doc,pageId,assets,title,close,message}:{doc:DesignDocument;pageId:string;assets:LocalAssets;title:string;close:()=>void;message:(text:string)=>void}){
 const frames=(doc.pages.find(page=>page.id===pageId)?.children||[]).map(id=>doc.nodes[id]).filter(node=>node?.type==='frame');
 const [selected,setSelected]=useState(frames.slice(0,3).map(node=>node.id));
 const [name,setName]=useState('design-app');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[report,setReport]=useState<D2CReport>();
 const toggle=(id:string)=>setSelected(current=>current.includes(id)?current.filter(value=>value!==id):current.length>=10?current:[...current,id]);
 async function generate(){
  if(!selected.length){setError('请至少选择一个画板');return;}
  setBusy(true);setError('');
  try{
   const ids=new Set<string>(),walk=(id:string)=>{const node=doc.nodes[id];if(!node)return;if(node.assetId)ids.add(node.assetId);node.children.forEach(walk);};
   selected.forEach(walk);
   const images=new Map<string,string>();
   await Promise.all([...ids].map(async id=>{try{images.set(id,await assets.dataURL(id));}catch{/* Missing images are reported by the generator. */}}));
   const result=generateReactProject(doc,selected,{name,title,images:id=>images.get(id)});
   const files=Object.entries(result.files).map(([path,body])=>({name:path,body:typeof body==='string'?new TextEncoder().encode(body):body}));
   const blob=exportArchive(files),url=URL.createObjectURL(blob),filename=(name.trim()||'design-app').replace(/[^A-Za-z0-9_-]+/g,'-')+'-react.zip';
   downloadURL(url,filename);setTimeout(()=>URL.revokeObjectURL(url),30_000);
   setReport(result.report);message(`已生成 ${result.report.pages} 个页面、${files.length} 个工程文件`);
  }catch(reason){setError(reason instanceof Error?reason.message:'生成失败');}
  finally{setBusy(false);}
 }
 return <Modal label="生成 React 项目" close={close}>
  <header><div><h2>生成 React 项目</h2><p>选择 1–10 个画板，下载可继续开发的 React + Vite 源码 ZIP。</p></div><button aria-label="关闭生成项目" onClick={close}>×</button></header>
  <label style={{display:'grid',gap:6}}>项目名称<input aria-label="项目名称" value={name} maxLength={48} onChange={event=>setName(event.target.value)}/></label>
  {frames.length?<div><h3>页面画板</h3><div style={{display:'grid',gap:6,maxHeight:260,overflow:'auto'}}>{frames.map(frame=><label key={frame.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 8px',border:'1px solid #e3e3df',borderRadius:6}}><input type="checkbox" checked={selected.includes(frame.id)} disabled={!selected.includes(frame.id)&&selected.length>=10} onChange={()=>toggle(frame.id)}/><span>{frame.name}</span><small style={{marginLeft:'auto',color:'#777'}}>{Math.round(frame.width)} × {Math.round(frame.height)}</small></label>)}</div></div>:<p role="alert">当前页面还没有画板。</p>}
  <p style={{color:'#666',fontSize:12}}>自动布局生成 flex；其余保持绝对定位。图片会打包到 <code>public/assets</code>，路由、主题变量、README 一并生成。阴影、蒙版、组件实例等会在报告中列出。</p>
  {error&&<p role="alert">{error}</p>}
  {report&&<section aria-label="生成报告"><h3>生成结果</h3><p>{report.pages} 个页面 · {report.nodes} 个图层 · {report.assets} 个图片资源</p>{report.warnings.length?<details><summary>需要核对的 {report.warnings.length} 项</summary><ul>{report.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul></details>:<p>未发现需要核对的内容。</p>}</section>}
  <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button onClick={close}>关闭</button><button disabled={busy||!selected.length} onClick={()=>void generate()}>{busy?'正在生成…':'生成并下载 ZIP'}</button></div>
 </Modal>;
}
