import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import type {DesignDocument} from '@design/document';
import type {ReadonlyDocumentStore} from '@design/editor-core';
import {designBoards,type DesignBoard} from '../../../packages/editor-core/src/design-overview';
import {DevelopmentBadge,UiIcon,WorkbenchMark,WorkspaceModes,type WorkspaceMode,type DesignFocus,type ImageCache} from '@design/shared-ui';
import {renderExportSVG} from './asset-export';
import {developmentLabels,matchesDevelopment,type StatusFilter} from '../../../packages/editor-core/src/handoff';
import styles from './overview.module.css';
type Images=Pick<ImageCache,'load'|'dataURL'>;
function BoardPreview({scene,board,images}:{scene:DesignDocument;board:DesignBoard;images:Images}){
 const root=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false),[url,setURL]=useState(''),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setVisible(true);observer.disconnect();}},{rootMargin:'250px'});observer.observe(root.current!);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!visible||board.hidden||!board.ids.length)return;let cancelled=false,objectURL='';setURL('');setError('');
  void renderExportSVG(scene,{ids:board.ids},id=>images.dataURL(id),()=>{if(cancelled)throw new Error('cancelled');}).then(svg=>{if(!cancelled){objectURL=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));setURL(objectURL);}}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'预览读取失败');});
  return()=>{cancelled=true;if(objectURL)URL.revokeObjectURL(objectURL);};
 },[visible,scene,board.id,images,attempt]);
 return <div ref={root} className={styles.preview}>{url?<img src={url} alt={board.name+' 设计图'} onError={()=>{setURL('');setError('预览读取失败');}}/>:error?<span role="status">{error}<button onClick={e=>{e.stopPropagation();retry(n=>n+1);}}>重试预览</button></span>:<span><UiIcon name="frame" size={30}/>{board.hidden?'隐藏的画板':board.ids.length?'正在生成预览…':'空白画布'}</span>}</div>;
}
export function DesignOverview({store,images,title,status,canEdit,navigate,change,open}:{store:ReadonlyDocumentStore;images:Images;title:string;status:string;canEdit:boolean;navigate:(path:string)=>Promise<void>;change:(mode:WorkspaceMode)=>void;open:(focus:DesignFocus)=>void}){
 const doc=useSyncExternalStore(store.subscribe,store.getSnapshot),boards=useMemo(()=>designBoards(doc),[doc]);
 const [page,setPage]=useState(''),[search,setSearch]=useState(''),[development,setDevelopment]=useState<StatusFilter>('all');
 const currentPage=doc.pages.some(p=>p.id===page)?page:'';
 const filtered=boards.filter(b=>matchesDevelopment(b.developmentStatus,development)&&(!currentPage||b.pageId===currentPage)&&(!search.trim()||[b.name,doc.pages.find(p=>p.id===b.pageId)?.name].join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
 return <div className={styles.overview}>
  <header><button className={styles.back} aria-label="返回工作台" title="返回工作台" onClick={()=>void navigate('/files')}><WorkbenchMark/></button><div className={styles.title}><strong>{title}</strong><span>{status}</span></div><WorkspaceModes mode="overview" change={change} canEdit={canEdit}/><span className={styles.permission}>{canEdit?'可编辑':'仅查看'}</span></header>
  <div className={styles.layout}><aside><div className={styles.sidebarTitle}>文件导航</div><button aria-current={!currentPage?'page':undefined} onClick={()=>setPage('')}><UiIcon name="grid" size={17}/>全部设计图<span>{boards.length}</span></button><div className={styles.sidebarTitle}>页面</div>{doc.pages.map(p=><button key={p.id} aria-current={currentPage===p.id?'page':undefined} onClick={()=>setPage(p.id)}><UiIcon name="file" size={16}/><span className={styles.pageName}>{p.name}</span><small>{boards.filter(b=>b.pageId===p.id).length}</small></button>)}<div className={styles.tip}><UiIcon name="code" size={18}/><p>研发模式<br/><span>查看标注、复制代码与导出切图</span></p></div></aside>
  <main><div className={styles.heading}><div><span>{title} / {currentPage?'页面':'文件总览'}</span><h1>{currentPage?doc.pages.find(p=>p.id===currentPage)?.name:'全部设计图'}<small>{filtered.length}</small></h1><p>选择一张设计图，继续{canEdit?'编辑或查看研发标注':'查看研发标注'}。</p></div><div className={styles.filters}><select aria-label="设计图开发状态" value={development} onChange={e=>setDevelopment(e.target.value as StatusFilter)}><option value="all">全部开发状态</option>{Object.entries(developmentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><label className={styles.search}><UiIcon name="search" size={17}/><input type="search" aria-label="搜索设计图" placeholder="搜索页面或画板" value={search} onChange={e=>setSearch(e.target.value)}/></label></div></div>
   {doc.pages.filter(p=>!currentPage||p.id===currentPage).map(p=>{const items=filtered.filter(b=>b.pageId===p.id);return items.length?<section className={styles.pageSection} key={p.id}><div className={styles.sectionHeading}><h2><UiIcon name="file" size={16}/>{p.name}<small>{items.length} 张设计图</small></h2><button onClick={()=>open({pageId:p.id,selection:[]})}>打开整页<UiIcon name="chevron" size={14}/></button></div><div className={styles.boards}>{items.map(b=><article key={b.id} className={styles.board} tabIndex={0} aria-label={'打开设计图 '+b.name} role="button" onClick={()=>open({pageId:b.pageId,selection:b.ids})} onKeyDown={e=>{if(e.target===e.currentTarget&&['Enter',' '].includes(e.key)){e.preventDefault();open({pageId:b.pageId,selection:b.ids});}}}><BoardPreview scene={doc} board={b} images={images}/>{b.developmentStatus&&<div className={styles.statusBadge}><DevelopmentBadge status={b.developmentStatus}/></div>}<div className={styles.boardInfo}><UiIcon name={b.id===p.id?'layers':'frame'} size={17}/><strong>{b.name}</strong><span>{b.width!==undefined?`${Math.round(b.width)} × ${Math.round(b.height!)}`:'页面画布'}</span></div></article>)}</div></section>:null;})}
   {!filtered.length&&<div className={styles.empty}><UiIcon name="search" size={32}/><p>没有匹配的页面或画板</p><button onClick={()=>{setSearch('');setDevelopment('all');}}>清空筛选</button></div>}
  </main></div>
 </div>;
}
