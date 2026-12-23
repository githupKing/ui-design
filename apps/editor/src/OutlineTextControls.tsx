import {useRef} from 'react';
import styles from './designer.module.css';

export function OutlineTextControls({convert,linked}:{convert:(file?:File)=>void;linked:boolean}){
 const file=useRef<HTMLInputElement>(null);
 return <div className={styles.textOutline}>
  <div className={styles.buttonRow}>
   <button title="文字转曲 (⌘ / Ctrl + Shift + O)" onClick={()=>convert()}>文字转曲</button>
   <button onClick={()=>file.current?.click()} title="本机解析字体轮廓，字体文件不会上传">用字体文件转曲</button>
   <input hidden ref={file} type="file" accept=".ttf,.otf,.ttc" aria-label="转曲字体文件" onChange={e=>{
    const selected=e.currentTarget.files?.[0];e.currentTarget.value='';if(selected)convert(selected);
   }}/>
  </div>
  <small>转曲后可编辑锚点。{linked?'文字链接会移除。':''}无法读取字形时将按显示轮廓描摹。</small>
 </div>;
}
