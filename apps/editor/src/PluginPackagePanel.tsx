import {useEffect,useRef,useState} from 'react';
import {importPackage,importPlugin,type PluginInput,packageWarnings,targetLabel,pluginOrigins,type PluginPackage,type PluginTarget} from '../../../packages/editor-core/src/plugin-package';
import {readLanhuOriginal} from './lanhu';
import styles from './plugin-package.module.css';

export function PackagePicker({onLoad,disabled,local,onReset}:{onReset?:()=>void;local?:boolean;onLoad:(p:PluginInput,sample:boolean)=>void;disabled?:boolean}){
  const input=useRef<HTMLInputElement>(null),[reading,setReading]=useState(false),[error,setError]=useState('');
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const sampleURL=new URL('../../../examples/plugins/handoff-check.zip',import.meta.url);
  async function load(files?:File[],download=false){
    if(files?.length===0||disabled||reading)return;
    if(!download)onReset?.();
    setReading(true);setError('');
    try{
      if(files){
        const plugin=local&&files.length===1&&/\.original$/i.test(files[0].name)
          ?await readLanhuOriginal(files[0]):await importPlugin(files);
        if(alive.current)onLoad(plugin,false);
      }else{
        const response=await fetch(sampleURL);
        if(!response.ok)throw new Error('无法读取示例插件');
        const file=new File([await response.blob()],'handoff-check.zip',{type:'application/zip'});
        const sample=await importPackage([file]);
        if(download&&alive.current){
          const link=document.createElement('a');
          link.href=URL.createObjectURL(file);link.download=file.name;
          document.body.append(link);link.click();link.remove();
          setTimeout(()=>URL.revokeObjectURL(link.href),30000);
          return;
        }
        if(alive.current)onLoad(sample,true);
      }
    }catch(e){setError((e as Error).message);}finally{setReading(false);}
  }
  return <div className={styles.picker} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void load([...e.dataTransfer.files]);}}>
    <input hidden ref={input} type="file" aria-label="选择插件包" accept={'.zip,.json,.js,.mjs,.cjs,.html,.htm'+(local?',.original':'')} multiple
      onChange={e=>{const files=[...(e.target.files||[])];e.target.value='';void load(files);}}/>
    <button type="button" disabled={disabled||reading} onClick={()=>input.current?.click()}>{reading?'正在检查…':'导入插件包'}</button>
    <span>支持界舟 JS 脚本、MasterGo 和 Figma 兼容插件。可拖入 JS、ZIP 或清单与入口文件。</span>
    <button type="button" disabled={disabled||reading} onClick={()=>void load()}>载入示例</button>
    <span>画板交付检查 · 统计文本和切图，在本地预览画板。{!local&&<button type="button" className={styles.template} disabled={disabled||reading} onClick={()=>void load(undefined,true)}>下载示例 ZIP</button>}</span>
    {error&&<div role="alert">{error}</div>}
  </div>;
}
export function PackageInfo({pkg,change,lanhu}:{pkg:PluginPackage;lanhu?:boolean;change?:(p:PluginPackage)=>void}){
  const [error,setError]=useState(''),input=useRef<HTMLInputElement>(null);
  const warnings=packageWarnings(pkg);
  return <section className={styles.info} aria-label="插件兼容性检查">
    <strong>{pkg.name} · {targetLabel[pkg.target]} API {pkg.api}</strong>
    <span>{pkg.ui?'含 HTML 面板':'单脚本'} · 异步导出 · 最长运行 {lanhu?15:5} 分钟</span>
    {lanhu&&<span>已核对蓝湖 v37 脚本与面板。勾选联网和本机存储后，在插件里选择浏览器登录，再点击「前往蓝湖授权」。授权后回到此页。</span>}
    {change&&<div className={styles.row}>
      <select aria-label="插件类型" value={pkg.target} onChange={e=>change({...pkg,target:e.target.value as PluginTarget})}>
        <option value="mastergo">MasterGo</option><option value="figma">Figma</option>
      </select>
      <input ref={input} aria-label="新增面板联网域名" placeholder="https://api.example.com"/>
      <button type="button" onClick={()=>{
        try{change({...pkg,origins:pluginOrigins([...pkg.origins,input.current!.value.trim()])});input.current!.value='';setError('');}
        catch(e){setError((e as Error).message);}
      }}>添加域名</button>
    </div>}
    {error&&<div role="alert">{error}</div>}
    {!pkg.origins.length?<span>未声明面板联网域名</span>:pkg.origins.map(o=><div className={styles.row} key={o}>
      <span>{o}</span>{change&&<button type="button" onClick={()=>change({...pkg,origins:pkg.origins.filter(v=>v!==o)})}>移除</button>}
    </div>)}
    {!lanhu&&(warnings.length?<div role="status">需核对的能力 · {warnings.join('、')}</div>:<span>静态检查未发现已知冲突，实际兼容性请试运行确认。</span>)}
    <details><summary>查看入口代码{pkg.ui?'和界面源码':''}</summary><pre>{pkg.main}</pre>{pkg.ui&&<pre>{pkg.ui}</pre>}</details>
  </section>;
}
