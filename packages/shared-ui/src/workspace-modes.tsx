import {UiIcon} from './icons';
import styles from './workspace-modes.module.css';
import type {DesignFocus} from '../../editor-core/src/design-overview';
export type {DesignFocus} from '../../editor-core/src/design-overview';
export type WorkspaceMode='overview'|'edit'|'dev';
export interface WorkspaceControls {
 initialFocus?:DesignFocus;
 onFocus?:(focus:DesignFocus)=>void;
 onMode?:(mode:WorkspaceMode,focus:DesignFocus)=>void;
 canEdit?:boolean;
}
export function WorkspaceModes({mode,change,canEdit=true,disabled=false}:{mode:WorkspaceMode;change:(mode:WorkspaceMode)=>void;canEdit?:boolean;disabled?:boolean}){
 return <nav className={styles.modes} aria-label="工作模式"><button type="button" disabled={disabled} aria-pressed={mode==='overview'} onClick={()=>change('overview')}><UiIcon name="grid" size={15}/><span>全部设计图</span></button><div><button type="button" disabled={disabled||!canEdit} title={canEdit?'编辑模式':'当前仅有查看权限'} aria-pressed={mode==='edit'} onClick={()=>change('edit')}><UiIcon name="edit" size={15}/><span>编辑</span></button><button type="button" disabled={disabled} aria-pressed={mode==='dev'} onClick={()=>change('dev')}><UiIcon name="code" size={16}/><span>研发</span></button></div></nav>;
}
