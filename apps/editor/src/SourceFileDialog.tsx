import {useEffect,useState} from 'react';
import type {DesignDocument} from '@design/document';
import {createDesignerRenderer,exportPlan} from '@design/renderer-konva';
import {LocalAssets,safeFilename} from './assets';
import {Modal} from './Modal';

async function sourcePreview(scene:DesignDocument,assets:LocalAssets):Promise<Uint8Array>{
 const page=scene.pages[0],roots=page.children.filter(id=>scene.nodes[id].visible),frame=roots.find(id=>scene.nodes[id].type==='frame');
 if(!roots.length){const canvas=document.createElement('canvas');canvas.width=480;canvas.height=320;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#f0edf5';ctx.fillRect(0,0,480,320);ctx.fillStyle='#667085';ctx.font='20px sans-serif';ctx.textAlign='center';ctx.fillText('空白设计',240,160);return Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0));}
 const host=document.createElement('div');Object.assign(host.style,{position:'fixed',left:'-10000px',top:'0',width:'800px',height:'600px',pointerEvents:'none'});host.setAttribute('aria-hidden','true');document.body.appendChild(host);
 const renderer=createDesignerRenderer(host,{readonly:true,onSelection:()=>{},onGeometry:()=>{},onScaleGeometry:()=>{},onCreate:()=>{},onTextEdit:()=>{},onViewport:()=>{},onError:()=>{},loadImage:assets.load});
 try{renderer.render(scene,page.id);const target={ids:frame?[frame]:roots},plan=exportPlan(scene,target),scale=Math.min(1,480/Math.max(1,plan.bounds.width),480/Math.max(1,plan.bounds.height));const value=await renderer.exportPNG(target,scale);return Uint8Array.from(atob(value.split(',')[1]),c=>c.charCodeAt(0));}finally{renderer.destroy();host.remove();}
}
export function SourceFileDialog({scene,title,assets,close}:{scene:DesignDocument;title:string;assets:LocalAssets;close:()=>void}){
 const [format,setFormat]=useState<'native'|'json'>('native'),[output,setOutput]=useState<{url:string;preview?:string;size:number;name:string}>(),[error,setError]=useState('');
 useEffect(()=>{let cancelled=false;const urls:string[]=[];setOutput(undefined);setError('');
  void(async()=>{try{const preview=format==='native'?await sourcePreview(scene,assets):undefined;const blob=format==='native'?await assets.native(scene,title,preview):await assets.portable(scene,title);if(cancelled)return;const url=URL.createObjectURL(blob);urls.push(url);const previewURL=preview?URL.createObjectURL(new Blob([preview],{type:'image/png'})):undefined;if(previewURL)urls.push(previewURL);setOutput({url,preview:previewURL,size:blob.size,name:safeFilename(title)+(format==='native'?'.design':'.design.json')});}catch(e){if(!cancelled)setError((e as Error).message);}})();
  return()=>{cancelled=true;urls.forEach(url=>URL.revokeObjectURL(url));};
 },[scene,title,assets,format]);
 const images=new Set(Object.values(scene.nodes).flatMap(n=>n.assetId?[n.assetId]:[])).size;
 return <Modal label="保存本地副本" close={close}><header><h2>保存本地副本</h2><button aria-label="关闭源文件导出" onClick={close}>×</button></header><p>{title} · {scene.pages.length} 个页面 · {Object.keys(scene.nodes).length} 个图层 · {images} 张图片</p><label>源文件格式 <select aria-label="源文件格式" value={format} onChange={e=>setFormat(e.target.value as 'native'|'json')}><option value="native">Design 源文件（.design）</option><option value="json">调试／兼容 JSON（.design.json）</option></select></label><p>保存当前完整设计、组件、样式、原型、切图配置和图片，可在本软件重新导入并继续编辑。</p><p>本地副本不包含云端评论、版本历史和团队成员。字体沿用原字体名称，换设备时需安装对应字体。</p>{output?.preview&&<img alt="源文件第一页预览" src={output.preview} style={{display:'block',maxWidth:'100%',maxHeight:220,margin:'16px auto',background:'#f0edf5',borderRadius:8}}/>}{error?<p role="alert">{error}</p>:output?<div style={{position:'sticky',bottom:-26,background:'white',padding:'14px 0 20px',borderTop:'1px solid #eee9f3'}}><a href={output.url} download={output.name} style={{display:'block',padding:'10px 14px',borderRadius:8,background:'#7565eb',color:'white',textDecoration:'none',textAlign:'center',overflowWrap:'anywhere'}}>下载 {output.name}</a><small style={{display:'block',marginTop:8,textAlign:'center'}}>{(output.size/1024/1024).toFixed(2)} MB · {format==='native'?'已打包并校验全部资源':'包含图片的兼容 JSON'}</small></div>:<p role="status">正在整理图片、生成预览并打包源文件…</p>}</Modal>;
}
