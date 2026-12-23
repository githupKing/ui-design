import {useEffect,useRef,useState} from 'react';
import {nodePage} from '../../../packages/editor-core/src/design-diff';
import type {DesignDocument} from '@design/document';
import {createDesignerRenderer} from '@design/renderer-konva';
import type {LocalAssets} from './assets';
export function ScenePreview({scene,assets,focusId}:{scene:DesignDocument;assets:LocalAssets;focusId?:string}){
 const canvas=useRef<HTMLDivElement>(null),renderer=useRef<ReturnType<typeof createDesignerRenderer>>(),[page,setPage]=useState(scene.pages[0].id),[error,setError]=useState('');
 useEffect(()=>{const r=createDesignerRenderer(canvas.current!,{readonly:true,onSelection:()=>{},onGeometry:()=>{},onScaleGeometry:()=>{},onCreate:()=>{},onTextEdit:()=>{},onViewport:()=>{},onError:setError,loadImage:assets.load});renderer.current=r;return()=>{r.destroy();renderer.current=undefined;};},[assets]);
 useEffect(()=>{const p=scene.pages.find(p=>p.id===(focusId?nodePage(scene,focusId):page))||scene.pages[0];renderer.current?.render(scene,p.id);renderer.current?.fit(focusId?[focusId]:undefined);if(focusId){renderer.current?.setSelection([focusId]);renderer.current?.zoom(renderer.current.diagnostics().scale*1.35);}else renderer.current?.setSelection([]);},[scene,page,focusId]);
 return <div><label>预览页面 <select aria-label="历史预览页面" disabled={!!focusId} value={focusId?nodePage(scene,focusId):scene.pages.some(p=>p.id===page)?page:scene.pages[0].id} onChange={e=>setPage(e.target.value)}>{scene.pages.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div ref={canvas} style={{height:280,marginTop:12,background:'#f0edf5',borderRadius:8,overflow:'hidden'}} aria-label="历史版本画布"/>{error&&<p role="alert">{error}</p>}</div>;
}
