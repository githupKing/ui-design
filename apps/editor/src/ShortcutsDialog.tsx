import {useState} from 'react';
import {shortcutGroups,shortcutLabel} from '../../../packages/editor-core/src/shortcuts';
import {useToolPreferences} from './tool-preferences';
import {Modal} from './Modal';
import styles from './shortcuts.module.css';
export function ShortcutsDialog({close,readOnly=false,canEdit=true}:{close:()=>void;readOnly?:boolean;canEdit?:boolean}){
 const [query,setQuery]=useState('');
 const {compatible,deep,typeFirst,change}=useToolPreferences();
 const rows=(g:typeof shortcutGroups[number]):(readonly [string,string,string])[]=>g.items.flatMap<readonly [string,string,string]>(row=>
   row[0]==='guideMeasure'&&readOnly?[['guideMeasure','悬停测距 / 锁定两层','悬停 / Shift+单击']]:
   row[0]==='panels'&&!readOnly&&canEdit?[
     ['nextSibling','下一个同级图层','Tab'],['previousSibling','上一个同级图层','Shift+Tab'],['panels','显示 / 隐藏面板','Mod+\\']
   ]:row[0]==='marquee'&&compatible?[['assets','搜索本地组件','M'],['marquee','框选','Shift+M'],['region','区域（不裁剪）','Q'],['connector','连接线（自动折线）','X']]:[row]);
 const groups=shortcutGroups.filter(g=>!readOnly||g.title==='画布'||g.title==='工具').map(g=>({...g,items:rows(g).filter(item=>(canEdit||item[0]!=='mode')&&(!readOnly||g.title==='画布'||['select','hand','slice'].includes(item[0]))&&(item[1]+' '+item[2]).toLowerCase().includes(query.toLowerCase()))}));
 return <Modal label="键盘快捷键" close={close}><header><div><h2>键盘快捷键</h2><p>输入文字和打开弹窗时，不会触发画布编辑快捷键。</p></div><button aria-label="关闭快捷键面板" onClick={close}>×</button></header>
 <div className={styles.preferences}>
  {!readOnly&&canEdit&&<label><input type="checkbox" checked={compatible} onChange={e=>change({compatible:e.target.checked})}/>使用 MasterGo 兼容键位</label>}
  {!readOnly&&canEdit&&!compatible&&<label><input type="checkbox" checked={typeFirst} onChange={e=>change({typeFirst:e.target.checked})}/>选中文字后优先输入字母</label>}
  <label><input type="checkbox" checked={deep} onChange={e=>change({deep:e.target.checked})}/>单击深选子图层</label>
  <small>{!readOnly&&canEdit&&<>{compatible?'M 搜组件，Shift+M 框选，Q 区域，S 切图，X 直箭头。':'M 框选。'}{!compatible&&typeFirst?'选中文字层后，单个字母将替换原文。':'选中文字层后，R、A 等快捷键切换工具。按 Enter 或双击后可输入任意字母。'}</>}按住 Ctrl / ⌘ 单击可临时{deep?'选择外层':'深选'}。</small>
 </div><input className={styles.search} aria-label="搜索快捷键" placeholder="搜索操作，如保存、编组、缩放…" value={query} onChange={e=>setQuery(e.target.value)}/><div className={styles.groups}>{groups.map(group=>!!group.items.length&&<section key={group.title}><h3>{group.title}</h3>{group.items.map(([id,label,keys])=><div className={styles.row} key={id}><span>{readOnly&&id==='escape'?'退出工具 / 清除选择':label}</span><kbd>{shortcutLabel(keys,navigator.platform)}</kbd></div>)}</section>)}</div>{groups.every(g=>!g.items.length)&&<p>没有找到相关快捷键。</p>}<p className={styles.note}>在图层列表中按 Shift 连选，按 Ctrl / ⌘ 加选或取消选择。{readOnly?'画布聚焦时按 Tab 切换面板。':'画布选中图层后按 Tab 切换同级，未选图层时按 Tab 切换面板。Windows 也支持 Ctrl+Y 重做。'}</p></Modal>;
}
