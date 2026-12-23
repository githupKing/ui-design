import {useEffect,useRef,useState} from 'react';
import {imageFilter,imageTileSize,type DesignNode} from '@design/document';
import type {LocalAssets} from './assets';
import {Field} from './controls';
import styles from './designer.module.css';

interface ImageProps {
  node:DesignNode;
  assets:LocalAssets;
  onCrop:()=>void;
  onReplace:()=>void;
  onFit:(fit:NonNullable<DesignNode['imageFit']>,tile?:[number,number])=>void;
  onAdjust:(value?:DesignNode['imageAdjustments'])=>void;
  onRemove?:()=>void;
}
export function ImageProperties({node,assets,onCrop,onReplace,onFit,onAdjust,onRemove}:ImageProps){
  const preview=useRef<HTMLCanvasElement>(null),[error,setError]=useState('');
  const [tile,setTile]=useState<[number,number]>();
  const values=node.imageAdjustments??{brightness:0,contrast:0,saturation:0};
  useEffect(()=>{
    let cancelled=false;setError('');setTile(undefined);
    const ctx=preview.current?.getContext('2d');ctx?.clearRect(0,0,480,192);
    if(node.assetId)void assets.load(node.assetId).then(image=>{
      if(cancelled||!ctx)return;
      const w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(480/w,192/h);
      setTile(imageTileSize(w,h));
      ctx.drawImage(image,(480-w*scale)/2,(192-h*scale)/2,w*scale,h*scale);
    }).catch(()=>{if(!cancelled)setError('图片暂时无法加载，可重试打开文件或替换图片。');});
    return ()=>{cancelled=true;};
  },[node.assetId,assets]);
  return <div className={styles.imageProperties}>
    <button className={styles.imagePreview} onClick={onCrop} aria-label="打开图片裁剪">
      <canvas style={{filter:imageFilter(node)}} ref={preview} width={480} height={192}/>
    </button>
    <div className={styles.imageControlRow}>
      <select aria-label="图片适配" value={node.imageCrop?'custom':node.imageFit||'cover'} onChange={e=>e.target.value==='custom'?onCrop():onFit(e.target.value as DesignNode['imageFit'] & string,tile)}>
        <option value="cover">填充裁剪</option><option value="contain">完整显示</option>
        <option value="stretch">拉伸</option><option value="tile" disabled={!tile}>平铺</option>
        <option value="custom">自由裁剪</option>
      </select>
      <button onClick={onReplace}>替换图片</button>
    </div>
    <div className={styles.buttonRow}>
      <button onClick={onCrop}>裁剪图片</button>
      {node.imageCrop&&<button onClick={()=>onFit('cover')}>重置裁剪</button>}
      {onRemove&&<button onClick={onRemove}>移除填充</button>}
    </div>
    <p className={styles.help}>双击图片可裁剪，拖入新图可替换。按住 Shift 拖入可新建图层。</p>
    <details className={styles.inspectorMore}><summary>图片调整</summary>
      {([['brightness','亮度'],['contrast','对比度'],['saturation','饱和度']] as const).map(([key,label])=>
        <Field key={key} label={label} min={-100} max={100} value={values[key]} onChange={value=>onAdjust({...values,[key]:value})}/>)}
      <button disabled={!node.imageAdjustments} onClick={()=>onAdjust()}>重置调整</button>
    </details>
    {error&&<p role="status" className={styles.help}>{error}</p>}
  </div>;
}
