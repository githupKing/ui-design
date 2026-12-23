import {effectiveGrids,type DesignDocument,type LayoutGrid} from '@design/document';
import {isLocked,type DesignerCommands} from '@design/editor-core';
import {GridFields,NumberField} from './grid-fields';
import {GridStylePanel} from './grid-style-panel';
import styles from './layout-aids.module.css';
export function LayoutAidProperties({doc,ownerId,commands,run,onOpenLibrary}:{doc:DesignDocument;ownerId:string;commands?:DesignerCommands;run?:(work:()=>void)=>void;onOpenLibrary?:()=>void}){
 const n=doc.nodes[ownerId],owner=n||doc.pages.find(p=>p.id===ownerId);if(!owner||n&&n.type!=='frame')return null;
 const editable=!!commands&&!isLocked(doc,ownerId),exec=(work:()=>void)=>run?run(work):work();
 const grids=n?effectiveGrids(doc,n):[],bound=!!n?.gridStyleId;
 const gridChange=(g:LayoutGrid,p:Partial<LayoutGrid>)=>exec(()=>commands!.updateGrid(ownerId,g.id,p));
 return <section className={styles.properties} aria-label="排版辅助属性">
 <GridStylePanel doc={doc} frameId={n?.id} commands={editable?commands:undefined} run={run} onOpenLibrary={onOpenLibrary}/>
 {n&&<><header><strong>布局网格</strong>{editable&&<button aria-label="添加布局网格" disabled={bound||grids.length>=8} onClick={()=>exec(()=>commands!.addGrid(ownerId))}>＋</button>}</header>{grids.map((g,i)=><GridFields key={g.id} grid={g} index={i} change={editable&&!bound?p=>gridChange(g,p):undefined} remove={editable&&!bound?()=>exec(()=>commands!.removeGrid(ownerId,g.id)):undefined}/>)}{bound&&<p>已关联样式。编辑样式可同步修改；解除关联后可单独调整。</p>}{!grids.length&&<p>为画板添加网格、列或行，辅助内容排版。</p>}</>}
 <header><strong>{n?'画板参考线':'页面参考线'}</strong><span>{owner.guides?.length||0}</span></header>
 {editable&&<div className={styles.gridRow}><button disabled={(owner.guides?.length||0)>=200} onClick={()=>exec(()=>commands!.addGuide(ownerId,'x',n?Math.round(n.width/2):0))}>＋ 垂直</button><button disabled={(owner.guides?.length||0)>=200} onClick={()=>exec(()=>commands!.addGuide(ownerId,'y',n?Math.round(n.height/2):0))}>＋ 水平</button></div>}
 <div className={styles.guideList}>{owner.guides?.map((g,i)=><div className={styles.gridRow} key={g.id}><NumberField label={(g.axis==='x'?'X':'Y')+' · '+(i+1)} value={g.position} min={-100000} max={100000} change={editable?v=>exec(()=>commands!.updateGuide(ownerId,g.id,v)):undefined}/>{editable&&<button aria-label={'删除参考线 '+(i+1)} onClick={()=>exec(()=>commands!.removeGuide(ownerId,g.id))}>−</button>}</div>)}</div><p>{n?'位置相对画板，随画板移动和复制。':'位置相对页面原点；从标尺拖到画板内，可添加画板参考线。'}</p><p>选中图层，按住 Option / Alt 并悬停其他图层或参考线可查看间距。</p>
 </section>;
}
