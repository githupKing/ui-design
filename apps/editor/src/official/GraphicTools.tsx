import {useEffect,useMemo,useState,type ReactNode} from 'react';
import type {DesignDocument} from '@design/document';
import {layoutText,selectionSVG} from '@design/renderer-konva';
import {defaultQR,graphicCapacity,qrGraphic,chartGraphic,chartKinds,chartPalettes,defaultChart,type ChartSettings,type QRSettings} from '../../../../packages/editor-core/src/tool-graphics';
import {download,safeFilename} from '../assets';
import {decode,encode,message,useObjectURL,type ToolProps} from './common';
import {attempt,ImportRows} from './ToolFields';
import s from './official.module.css';

function Graphic<T>({tools,options,render,qr=false,children}:{tools:ToolProps;options:T;render:(value:T)=>DesignDocument;qr?:boolean;children:ReactNode}){
  const [current,setCurrent]=useState(options),[error,setError]=useState('');
  useEffect(()=>{
    if(current===options)return;
    const timer=setTimeout(()=>{setCurrent(options);setError('');},140);
    return ()=>clearTimeout(timer);
  },[options,current]);
  const result=useMemo(()=>attempt(()=>{
    const scene=render(current),ids=scene.pages[0].children,root=scene.nodes[ids[0]];
    const svg=selectionSVG(scene,{ids},{imageData:{},textLayout:layoutText});
    return {scene,name:safeFilename(root.name),blob:new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),width:root.width,height:root.height};
  }),[current,render]);
  const g=result.value,url=useObjectURL(g?.blob),ready=!!(g&&url&&options===current);
  const capacity=useMemo(()=>g?graphicCapacity(tools.doc,g.scene):'',[tools.doc,g]);
  const png=async()=>{
    if(!g||!url)throw Error('请等待预览加载完成');
    const img=await decode(url),canvas=document.createElement('canvas');
    canvas.width=g.width;canvas.height=g.height;
    const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=!qr;ctx.drawImage(img,0,0,g.width,g.height);
    return encode(canvas,'image/png',1,g.name);
  };
  return <>
    <div className={s.scroll}>
      <div className={qr?s.qr:s.chart}>
        <div className={s.controls}>{children}</div>
        <div className={s.artboard} aria-busy={current!==options}>
          {url&&g?<img src={url} alt={qr?'二维码预览':'图表预览'}/>:result.error?<div role="alert" className={s.error}>{result.error}</div>:null}
        </div>
      </div>
      <div className={s.compare}><span>{qr?'保留四周静区，使用前请扫码核对':'图表、图例和文字均可单独编辑'}</span>{g&&<span>{g.width} × {g.height} px</span>}</div>
      {(error||capacity)&&<div role="alert" className={s.error}>{error||capacity}</div>}
    </div>
    <div className={s.actions}>
      <button disabled={!ready} onClick={()=>g&&download(g.blob,g.name+'.svg')}>下载 SVG</button>
      <button disabled={!ready} onClick={async()=>{try{const f=await png();download(f,f.name);}catch(e){setError(message(e));}}}>下载 PNG</button>
      <span/>
      {(qr||capacity)&&<button disabled={!ready||!tools.canEdit} onClick={()=>tools.apply(async()=>({kind:'file',file:await png()}))}>插入图片</button>}
      <button disabled={!ready||!tools.canEdit||!!capacity} className={s.primary} onClick={()=>g&&tools.apply({kind:'graphic',scene:g.scene})}>{qr?'插入矢量二维码':'插入图表'}</button>
    </div>
  </>;
}
export function QRTool(tools:ToolProps){
  const [q,set]=useState(defaultQR);
  return <Graphic tools={tools} options={q} render={qrGraphic} qr>
    <div>链接或文字<textarea aria-label="链接或文字" rows={4} maxLength={2048} placeholder="请输入网址或文字" value={q.content} onChange={e=>set({...q,content:e.target.value})}/></div>
    <div className={s.compare}><span>按 UTF-8 编码</span><span>{new TextEncoder().encode(q.content).length} / 512 字节</span></div>
    <div className={s.row}>
      <label>边长<input aria-label="边长" type="number" value={q.size} min="64" max="2048" onChange={e=>set({...q,size:Number(e.target.value)})}/>px</label>
      <label>纠错等级<select aria-label="纠错等级" value={q.level} onChange={e=>set({...q,level:e.target.value as QRSettings['level']})}>
        <option value="L">低 L</option><option value="M">中 M</option><option value="Q">高 Q</option><option value="H">最高 H</option>
      </select></label>
    </div>
    {(['ink','paper'] as const).map(k=><div className={s.row} key={k}>
      <label>{k==='ink'?'前景色':'背景色'}<input type="color" value={q[k]} onChange={e=>set({...q,[k]:e.target.value})}/></label>
      <code>{q[k].toUpperCase()}</code>
    </div>)}
    <div className={s.row}><button onClick={()=>set({...defaultQR,content:q.content})}>还原样式</button></div>
  </Graphic>;
}
export function ChartTool(tools:ToolProps){
  const [q,set]=useState(defaultChart);
  return <Graphic tools={tools} options={q} render={chartGraphic}>
    <div className={s.row}>
      <select aria-label="图表类型" value={q.kind} onChange={e=>set({...q,kind:e.target.value as ChartSettings['kind']})}>
        {Object.entries(chartKinds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select>
      <input aria-label="图表标题" placeholder="图表标题" value={q.title} maxLength={80} onChange={e=>set({...q,title:e.target.value})}/>
      <label><input type="checkbox" checked={q.labels} onChange={e=>set({...q,labels:e.target.checked})}/>{q.kind==='pie'||q.kind==='donut'?'显示占比':'显示数值'}</label>
    </div>
    <div className={s.row}>
      <textarea aria-label="图表数据" rows={4} value={q.data} placeholder="每行一组名称,数值" maxLength={10000} onChange={e=>set({...q,data:e.target.value})}/>
      <div>
        <div className={s.row}><ImportRows label="导入数据" set={data=>set(prev=>({...prev,data}))}/>
          <button onClick={()=>set({...q,data:defaultChart.data})}>示例数据</button></div>
        <p>粘贴名称和数值两列，支持 2 至 12 组</p>
        <div className={s.row}>{chartPalettes.map((colors,i)=><button key={i} aria-label={'配色 '+(i+1)} aria-pressed={colors===q.colors} onClick={()=>set({...q,colors})}>
          {colors.slice(0,4).map(c=><i key={c} style={{backgroundColor:c}}/>)}</button>)}</div>
      </div>
    </div>
  </Graphic>;
}
