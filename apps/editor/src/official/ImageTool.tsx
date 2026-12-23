import {useEffect,useMemo,useState} from 'react';
import {safeFilename} from '../assets';
import {normalizeImage} from '../image-input';
import {ImageActions,Picker,bytes,decode,encode,message,saving,useObjectURL,type ToolProps} from './common';
import s from './official.module.css';

type Input={blob:Blob;name:string;img:HTMLImageElement;url:string};
type Output={file:File;count?:number;rgb?:number[]};
type Point={x:number;y:number;extra:{x:number;y:number}[]};
type Request={source:Input;width:number;height:number;type:string;point?:Point;tolerance:number;connected:boolean;quality:number};
function processImage(req:Request,ready:(out:Output)=>void,fail:(error:unknown)=>void){
  const {source,width,height,type,point,tolerance,connected,quality}=req;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  let worker:Worker|undefined;
  const stop=()=>{worker?.terminate();canvas.width=canvas.height=0;};
  const write=(count?:number,rgb?:number[])=>{
    const name=safeFilename(source.name.replace(/\.[^.]+$/,''))+(point?'-抠图':'-压缩');
    encode(canvas,type,quality/100,name).then(file=>ready({file,count,rgb})).catch(fail);
  };
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:!!point});
    if(!ctx)throw Error('浏览器无法处理当前尺寸的图片');
    if(type==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);}
    ctx.imageSmoothingQuality='high';ctx.drawImage(source.img,0,0,width,height);
    if(point){
      const pixels=ctx.getImageData(0,0,width,height).data;
      worker=new Worker(new URL('./cutout.worker.ts',import.meta.url));
      worker.onmessage=({data})=>{
        worker?.terminate();
        if(data.error){fail(Error(data.error));return;}
        try{ctx.putImageData(new ImageData(data.pixels,width,height),0,0);write(data.count,data.rgb);}
        catch(e){fail(e);}
      };
      worker.onerror=()=>{stop();fail(Error('抠图处理失败，请重试'));};
      worker.postMessage({...point,width,height,tolerance,connected,pixels},[pixels.buffer]);
    }else write();
  }catch(e){stop();fail(e);}
  return stop;
}

export function ImageTool({cutout,...tools}:ToolProps&{cutout:boolean}){
  const n=tools.selection.length===1?tools.doc.nodes[tools.selection[0]]:undefined;
  const [file,pick]=useState<File>(),[source,setSource]=useState<Input>(),[readError,readFail]=useState('');
  const [type,setType]=useState('image/webp'),[quality,setQuality]=useState(82),[edge,setEdge]=useState(0);
  const [point,setPoint]=useState<Point>(),[tolerance,setTolerance]=useState(24),[connected,setConnected]=useState(true);
  const [original,showOriginal]=useState(false);
  useEffect(()=>{
    let live=true,url='';
    setSource(undefined);setPoint(undefined);showOriginal(false);readFail('');
    if(!file&&!n?.assetId)return;
    (async()=>{
      const blob=file?await normalizeImage(file):await tools.assets.original(n!.assetId!);
      if(!live)return;
      url=URL.createObjectURL(blob);
      const img=await decode(url);
      if(!live)return;
      const max=Math.max(img.naturalWidth,img.naturalHeight);
      setEdge(Math.min(max,8192));setSource({blob,url,img,name:file?.name||n?.name||'图片'});
      if(!cutout){
        const webp=document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
        setType(webp?'image/webp':blob.type==='image/jpeg'?'image/jpeg':'image/png');
      }
    })().catch(e=>{if(live)readFail(message(e));});
    return ()=>{live=false;if(url)URL.revokeObjectURL(url);};
  },[file,n?.assetId,n?.name,tools.assets,cutout]);
  const w=source?.img.naturalWidth||0,h=source?.img.naturalHeight||0,max=Math.max(w,h);
  const valid=Number.isInteger(edge)&&edge>=1&&edge<=8192;
  const scale=cutout?1:Math.min(1,edge/max),width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
  const tooBig=cutout&&(w*h>12_000_000||max>8192);
  const request=useMemo<Request|undefined>(()=>source&&!tooBig&&(cutout?point:valid)
    ?{source,width,height,type:cutout?'image/png':type,point,tolerance,connected,quality}:undefined,
    [source,tooBig,cutout,point,valid,width,height,type,tolerance,connected,quality]);
  const [processed,setProcessed]=useState<{req:Request;out?:Output;error?:string}>();
  useEffect(()=>{
    setProcessed(undefined);
    if(!request)return;
    let live=true,stop:(()=>void)|undefined;
    const timer=window.setTimeout(()=>{
      stop=processImage(request,out=>{if(live)setProcessed({req:request,out});},e=>{if(live)setProcessed({req:request,error:message(e)});});
    },140);
    return ()=>{live=false;window.clearTimeout(timer);stop?.();};
  },[request]);
  const result=request&&processed?.req===request?processed:undefined,out=result?.out;
  const url=useObjectURL(out?.file);
  const alert=readError||result?.error||(tooBig?'抠图支持长边 8192 px 内、最多 1200 万像素，请先缩小图片。':source&&!cutout&&!valid?'长边应为 1 到 8192 的整数':out&&out.file.size>5242880?'结果超过 5 MB，仅可下载。':'');
  const canReplace=tools.targets.length===1&&!!n?.assetId;
  return <>
    <div className={s.scroll}>
      <div className={s.row}>
        <Picker label="选择图片" onFile={pick}/>
        {file&&n?.assetId&&<button onClick={()=>pick(undefined)}>选中图层</button>}
        <span className={s.trim} title={source?.name}>{source?.name||'PNG、JPEG、WebP，最大 5 MB'}</span>
        {out&&<button onClick={()=>showOriginal(!original)}>{original?'查看效果':'查看原图'}</button>}
      </div>
      {source?<><div className={s.preview}>
        <img className={cutout&&!tooBig?s.pick:''} src={!original&&url||source.url} alt={original||!url?'原图':'处理结果'}
          title={cutout?'点击图片中的背景取色':undefined}
          onClick={e=>{
            if(!cutout||tooBig)return;
            const rect=e.currentTarget.getBoundingClientRect();
            const xy={x:Math.max(0,Math.min(w-1,Math.floor(w*(e.clientX-rect.left)/rect.width))),y:Math.max(0,Math.min(h-1,Math.floor(h*(e.clientY-rect.top)/rect.height)))};
            if(e.shiftKey&&point){
              if(point.extra.length<7)setPoint({...point,extra:[...point.extra,xy]});
            }else setPoint({...xy,extra:[]});
            showOriginal(false);
          }}/>
        </div>
        <div className={s.compare}>
          <span>原图 {w} × {h} · {bytes(source.blob.size)}</span>
          {out?<span>结果 {width} × {height} · {bytes(out.file.size)}{!cutout&&' · '+saving(source.blob.size,out.file.size)}</span>:request&&!alert?'正在处理…':null}
        </div>
        {cutout?<><div className={s.row}>
          <label>容差<input aria-label="容差" type="range" min="0" max="150" value={tolerance} onChange={e=>setTolerance(+e.target.value)}/>{tolerance}</label>
          <label><input type="checkbox" checked={connected} onChange={e=>setConnected(e.target.checked)}/>仅去除相连背景</label>
          {!!point?.extra.length&&<button onClick={()=>setPoint({...point,extra:point.extra.slice(0,-1)})}>撤回取色</button>}
          <button disabled={!point} onClick={()=>{setPoint(undefined);showOriginal(false);}}>重置取色</button>
        </div>
        <p>{out?.rgb?<><i style={{background:'rgb('+out.rgb.join(',')+')'}}/>已去除 {out.count?.toLocaleString()} 个像素 · {(point?.extra.length||0)+1}/8 个取色点。按住 Shift 点击可追加取色。</>:'点击背景取色。容差越大，去除的相近颜色越多。'}</p></>:<>
          <div className={s.row}>
            <label>格式<select aria-label="格式" value={type} onChange={e=>setType(e.target.value)}>
              <option value="image/webp">WebP</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option>
            </select></label>
            <label>长边<input aria-label="长边" type="number" min="1" max={8192} value={edge||''} onChange={e=>setEdge(+e.target.value)}/>px</label>
            {type!=='image/png'&&<label>质量<input aria-label="质量" type="range" min="1" max="100" value={quality} onChange={e=>setQuality(+e.target.value)}/>{quality}</label>}
          </div>
          <p>{type==='image/jpeg'?'JPEG 的透明区域会转为白色。':type==='image/png'?'PNG 使用无损编码，缩小长边可降低体积。':'WebP 保留透明区域。'}{out&&out.file.size>=source.blob.size?'结果没有变小，建议调整尺寸或格式。':'长边超过原图时保持原尺寸。'}</p>
        </>}
      </>:<div className={s.empty}>{file||n?.assetId?readError?'未能读取图片':'正在读取图片…':'选中一个图片图层或带图片填充的图形，也可从本地选择图片。'}</div>}
      {alert&&<div role="alert" className={s.error}>{alert}</div>}
    </div>
    <div className={s.actions}>
      <span>{cutout?'输出透明 PNG':'保留原图层尺寸和位置'}</span>
      <ImageActions tools={{...tools,targets:canReplace?tools.targets:[]}} disabled={!out} downloadable={out?.file} getFile={async()=>out!.file}/>
    </div>
  </>;
}
