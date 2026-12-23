import {useEffect,useState} from 'react';
import type {DesignDocument,DesignStyle,DesignVariable} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {resourceUsage} from '../../../packages/editor-core/src/design-system';
import {exportDesignTokens} from '../../../packages/editor-core/src/design-tokens';
import styles from './share.module.css';
export const styleLabels={color:'颜色',text:'文字',grid:'网格',effect:'特效',stroke:'描边'};
export function DesignSystemResources({doc,commands}:{doc:DesignDocument;commands:DesignerCommands}){
 const [kind,setKind]=useState<'styles'|'variables'>('styles'),[search,setSearch]=useState(''),[message,setMessage]=useState(''),[page,setPage]=useState(0),[format,setFormat]=useState<'json'|'css'|'scss'>('css'),[download,setDownload]=useState<{url:string;name:string}>();
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url);},[download]);
 const items=Object.entries<DesignStyle|DesignVariable>(kind==='styles'?doc.styles:doc.variables?.items||{}).filter(([,v])=>v.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),last=Math.max(0,Math.ceil(items.length/20)-1),current=Math.min(page,last);
 const run=(fn:()=>void)=>{try{fn();setMessage('已更新资源配置，发布新版本后协作者可获取。');}catch(e){setMessage((e as Error).message);}};
 const tokens=()=>run(()=>{const data=exportDesignTokens(doc,format);setDownload({url:URL.createObjectURL(new Blob([data],{type:format==='json'?'application/json':'text/plain'})),name:'design-tokens.'+format});});
 return <details><summary>管理当前文件的设计系统</summary><p>标记需要共享的样式与变量，检查使用情况；引用资源可先转为本地资源再编辑。</p><div className={styles.libraryTabs}><select aria-label="设计系统资源类型" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setPage(0);}}><option value="styles">颜色、文字与网格样式</option><option value="variables">变量</option></select><input aria-label="搜索设计系统资源" placeholder="搜索资源" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></div>
 <div className={styles.list}>{items.slice(current*20,current*20+20).map(([id,v])=><div key={id}><span>{v.name}<small>{'kind' in v?styleLabels[v.kind]+' · ':''}{resourceUsage(doc,kind,id)} 个图层使用 · {v.library?`引自共享库 v${v.library.version}`:v.published?'下次发布时共享':'仅本地'}</small></span>{v.library?<button onClick={()=>run(()=>commands.detachResource(kind,id))}>转为本地</button>:<label><input aria-label={'发布资源 '+v.name} type="checkbox" checked={!!v.published} onChange={e=>run(()=>commands.publishResource(kind,id,e.target.checked))}/>发布</label>}</div>)}</div>{!items.length&&<p>还没有匹配的资源，可在属性面板中创建。</p>}{last>0&&<div><button disabled={!current} onClick={()=>setPage(current-1)}>上一页</button> {current+1} / {last+1} <button disabled={current===last} onClick={()=>setPage(current+1)}>下一页</button></div>}
 <div className={styles.libraryTabs}><select aria-label="Token 格式" value={format} onChange={e=>setFormat(e.target.value as typeof format)}><option value="css">CSS 变量</option><option value="scss">SCSS 变量</option><option value="json">JSON（含引用与模式）</option></select><button onClick={tokens}>生成设计 Token</button>{download&&<a href={download.url} download={download.name}>下载 {download.name}</a>}</div>{message&&<p role="status">{message}</p>}</details>;
}
