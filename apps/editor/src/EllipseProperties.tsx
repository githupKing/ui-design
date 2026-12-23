import {defaultEllipseArc,type DesignNode,type EllipseArc} from '@design/document';
import type {DesignerCommands} from '@design/editor-core';
import {Field} from './controls';
import styles from './designer.module.css';

export function EllipseProperties({node,commands,run}:{node:DesignNode;commands:DesignerCommands;run:(task:()=>void)=>void}){
 const arc=node.ellipseArc||defaultEllipseArc(),set=(patch:Partial<EllipseArc>)=>run(()=>commands.setEllipseArc(node.id,{...arc,...patch}));
 return <><div className={styles.fieldGrid}>
  <label className={styles.field}><span>类型</span><select aria-label="圆弧类型" value={arc.mode} onChange={e=>set({mode:e.target.value as EllipseArc['mode']})}><option value="sector">扇形 / 圆环</option><option value="arc">开口圆弧</option></select></label>
  <Field label="内径 %" value={arc.innerRatio*100} min={0} max={100} disabled={arc.mode==='arc'} onChange={v=>set({innerRatio:v/100})}/>
  <Field label="起始角 °" value={arc.start} min={-360} max={360} onChange={v=>set({start:v})}/>
  <Field label="扫过角 °" value={arc.sweep} min={-360} max={360} onChange={v=>set({sweep:v})}/>
 </div><div className={styles.fieldGrid}><button onClick={()=>run(()=>commands.setEllipseArc(node.id,undefined))} disabled={!node.ellipseArc}>恢复完整椭圆</button><button onClick={()=>run(()=>commands.ellipseToPath(node.id))} disabled={!arc.sweep}>转为普通路径</button></div><p className={styles.help}>拖动圆弧手柄调整角度和内径；Shift 按 15° 吸附，Esc 取消。</p></>;
}
