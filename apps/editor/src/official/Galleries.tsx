import {useEffect,useMemo,useState} from 'react';
import {icons,iconGroups,iconSVG} from '../../../../packages/editor-core/src/official-icons';
import {normalizeImage} from '../image-input';
import type {LocalAssets} from '../assets';
import {materials} from './materials';
import {ImageActions,Picker,decode,encode,useObjectURL,type ToolProps} from './common';
import s from './official.module.css';

function Filters({groups,group,select,search,update,label}:{groups:string[];group:string;select:(key:string)=>void;search:string;update:(q:string)=>void;label:string}){
  return <div className={s.filters}>
    <input type="search" value={search} onChange={e=>update(e.target.value)} placeholder={label} aria-label={label}/>
    <div className={s.chips}>{groups.map(name=><button aria-pressed={group===name} key={name} onClick={()=>select(name)}>{name}</button>)}</div>
  </div>;
}
export function IconGallery({canEdit,apply}:ToolProps){
  const [search,update]=useState(''),[group,select]=useState('全部'),[color,setColor]=useState('#242931'),[size,setSize]=useState(24),[name,pick]=useState('');
  const visible=icons.filter(item=>(group==='全部'||item.group===group)&&(item.name+' '+item.keywords).includes(search.trim().toLowerCase()));
  const chosen=visible.find(item=>item.name===name)??visible[0];
  return <>
    <Filters label="搜索图标，支持中文和英文" {...{search,update,group,select}} groups={['全部',...iconGroups]}/>
    <div className={s.scroll} key={group}>
      <div className={s.icons} style={{color}}>
        {visible.map(item=><button key={item.name} title={item.name} aria-pressed={item===chosen} onClick={()=>pick(item.name)}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" stroke={color} fill="none" strokeWidth="1.7"><path d={item.path}/></svg>
          <span>{item.name}</span>
        </button>)}
      </div>
      {!visible.length&&<div className={s.empty}>没有匹配的图标，试试其他名称或分类</div>}
    </div>
    <div className={s.actions}>
      <span>{chosen?.name} · {visible.length} 个图标</span>
      <label>颜色<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
      <label>尺寸<input aria-label="尺寸" type="number" value={size||''} min="12" max="512" onChange={e=>setSize(Number(e.target.value))}/>px</label>
      <button className={s.primary} disabled={!chosen||!canEdit||size<12||size>512||!Number.isInteger(size)} onClick={()=>{
        const file=new File([iconSVG(chosen,size,color)],chosen.name+'.svg',{type:'image/svg+xml'});
        apply({kind:'file',file});
      }}>插入图标</button>
    </div>
  </>;
}

type Material={key:string;name:string;group:string;asset?:string;src?:string;file?:File};
const library:Material[]=materials.map(item=>({...item,key:item.name}));
function Thumbnail({item,assets}:{item:Material;assets:LocalAssets}){
  const [blob,set]=useState<Blob>(),[failed,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    if(item.asset)assets.original(item.asset).then(b=>{if(live)set(b);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[item.asset,assets]);
  const url=useObjectURL(item.file||blob),src=item.src||url;
  if(failed)return <span>图片不可用</span>;
  return src?<img alt="" loading="lazy" decoding="async" src={src} onError={()=>fail(true)}/>:<span>读取中…</span>;
}
export function ImageGallery(tools:ToolProps){
  const [search,update]=useState(''),[group,choose]=useState('全部'),[key,pick]=useState(''),[page,setPage]=useState(0);
  const [local,setLocal]=useState<Material>(),[error,fail]=useState('');
  const select=(name:string)=>{choose(name);update('');setPage(0);pick('');fail('');};
  const current=useMemo(()=>{
    if(group!=='当前文件')return [];
    const refs=new Map<string,Material>();
    for(const n of Object.values(tools.doc.nodes))if(n.assetId&&!refs.has(n.assetId))refs.set(n.assetId,{key:n.assetId,name:n.name,asset:n.assetId,group});
    return [...refs.values()];
  },[group,tools.doc]);
  const list=group==='当前文件'?current:group==='本地图片'&&local?[local]:library;
  const filtered=list.filter(item=>(group==='全部'||item.group===group)&&item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const last=Math.max(0,Math.ceil(filtered.length/12)-1),index=Math.min(last,page),visible=filtered.slice(index*12,index*12+12);
  const chosen=visible.find(m=>m.key===key)??visible[0];
  async function file(){
    if(chosen.file)return chosen.file;
    if(chosen.asset)return {assetId:chosen.asset,name:chosen.name};
    const img=await decode(chosen.src!),canvas=document.createElement('canvas');
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    canvas.getContext('2d')!.drawImage(img,0,0);
    return encode(canvas,'image/png',1,chosen.name);
  }
  return <>
    <Filters label="搜索本分类中的图片" groups={['全部','风景','头像','封面','当前文件',...(local?['本地图片']:[])]} {...{search,group,select}} update={v=>{update(v);setPage(0);}}/>
    <div className={s.scroll} key={group+':'+index}>
      <div className={s.images}>
        {visible.map(item=><button key={item.key} aria-label={item.name} aria-pressed={item===chosen} onClick={()=>pick(item.key)}>
          <Thumbnail item={item} assets={tools.assets}/><span title={item.name}>{item.name}</span>
        </button>)}
      </div>
      {!visible.length&&<div className={s.empty}>{group==='当前文件'&&!search?'文件中还没有图片，请导入或使用内置素材':'没有找到匹配的图片'}</div>}
      {last>0&&<div className={s.pager}><button disabled={!index} onClick={()=>setPage(index-1)}>上一页</button>{index+1} / {last+1}<button disabled={index===last} onClick={()=>setPage(index+1)}>下一页</button></div>}
    </div>
    {error&&<div className={s.error} role="alert">{error}</div>}
    <div className={s.actions}>
      <Picker label="导入本地图片" onFile={async f=>{
        try{const file=await normalizeImage(f);setLocal({file,name:file.name,group:'本地图片',key:'local-'+Date.now()});select('本地图片');}
        catch(e){fail((e as Error).message);}
      }}/>
      <span title={chosen?.name}>{chosen?.name||'未选择'}{!tools.targets.length&&tools.selection.length?' · 当前选区无法填充':''}</span>
      <ImageActions tools={tools} getFile={file} disabled={!chosen}/>
    </div>
  </>;
}
