import {useState} from 'react';
import {copyText} from '@design/shared-ui';
import {Modal} from './Modal';
import styles from './share.module.css';

export function DraftLinkDialog({url,close,exportSource,message}:{
 url:string;close:()=>void;exportSource?:()=>void;message:(value:string)=>void;
}){
 const [manual,setManual]=useState(false);
 async function copy(){
   if(!await copyText(url)){setManual(true);return;}
   close();message('已复制本机定位链接，仅限当前账号和浏览器');
 }
 return <Modal label="本机草稿定位" close={close}>
  <header><div><h2>仅限本机打开</h2>
   <p>这份草稿保存在当前浏览器。定位链接仅供同一账号在此浏览器中使用，其他人无法通过链接查看文件。</p></div>
   <button aria-label="关闭定位提示" onClick={close}>×</button></header>
  {exportSource&&<p>需要交给同事时，可以导出 .design 源文件，或先将草稿保存到云端再分享。</p>}
  {manual&&<input readOnly autoFocus value={url} aria-label="手动复制本机定位链接" onFocus={e=>e.currentTarget.select()}/>}
  <div className={styles.create}>
   {exportSource&&<button onClick={()=>{close();exportSource();}}>导出源文件</button>}
   <button onClick={()=>void copy()}>复制本机定位链接</button>
  </div>
 </Modal>;
}
