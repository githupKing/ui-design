import {useEffect,useState,type ReactNode} from 'react';
import {WorkbenchMark} from './icons';
import {BRAND_NAME} from './brand';
import styles from './workspace-loading.module.css';

export function WorkspaceLoading({title='正在打开设计文件',description='正在读取画板与图层',error,variant='editor',onRetry,onBack,actions}:{title?:string;description?:string;error?:string;variant?:'editor'|'workspace';onRetry?:()=>void;onBack?:()=>void;actions?:ReactNode}){
 const [slow,setSlow]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{setSlow(false);if(error)return;const timer=setTimeout(()=>setSlow(true),8000);return()=>clearTimeout(timer);},[error,attempt]);
 const retry=()=>{setSlow(false);setAttempt(value=>value+1);onRetry?.();};
 const skeleton=<><span/><span/><span/><span/></>;
 return <section className={`${styles.screen} ${error?styles.failed:''}`} aria-label={error?'文件加载失败':title} aria-busy={!error}>
  <div className={styles.chrome} aria-hidden="true"><div className={styles.brand}><WorkbenchMark size={25}/><span>{BRAND_NAME}</span></div><span className={styles.fileName}/><div className={styles.toolbar}>{skeleton}</div><div className={styles.account}/></div>
  <div className={`${styles.body} ${variant==='workspace'?styles.workspace:''}`}>
   <aside className={styles.left} aria-hidden="true"><div className={styles.sectionHeading}/><div className={styles.page}/><div className={styles.divider}/><div className={styles.sectionHeading}/><div className={styles.layers}>{skeleton}<div>{skeleton}</div></div></aside>
   <div className={styles.canvas}>
    <div className={styles.canvasGhost} aria-hidden="true"><div/><div/><div/></div>
    <div className={styles.center}>
     <div className={styles.emblem} aria-hidden="true">{error?<span>!</span>:<WorkbenchMark size={38}/>}</div>
     <div role={error?'alert':'status'} aria-live="polite"><h1>{error?'暂时无法打开':title}</h1><p>{error||description}</p></div>
     {!error&&<div className={styles.track} aria-hidden="true"><span/></div>}
     {slow&&!error&&<p className={styles.slow}>加载时间较长，可以继续等待或重新加载。</p>}
     <div className={styles.actions}>{(error||slow)&&onRetry&&<button className={styles.retry} onClick={retry}>重新加载</button>}{actions}{onBack&&<button className={styles.back} onClick={onBack}>返回工作台</button>}</div>
    </div>
   </div>
   {variant==='editor'&&<aside className={styles.right} aria-hidden="true"><div className={styles.tabs}>{skeleton}</div><div className={styles.divider}/><div className={styles.sectionHeading}/><div className={styles.fields}>{skeleton}</div><div className={styles.divider}/><div className={styles.sectionHeading}/><div className={styles.fields}>{skeleton}</div></aside>}
  </div>
 </section>;
}
