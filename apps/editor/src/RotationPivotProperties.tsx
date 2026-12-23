import type {DesignDocument} from '@design/document';
import {worldMatrix,nodeBounds,unionBounds,transformPoint,topLevelSelection,type Point} from '@design/editor-core';
import {Field} from './controls';
import styles from './designer.module.css';
export function RotationPivotProperties({doc,ids,pivot,change,rotate}:{doc:DesignDocument;ids:string[];pivot?:Point;change:(p:Point|undefined)=>void;rotate:(degrees:number)=>void}){
 const roots=topLevelSelection(doc,ids),n=roots.length===1?doc.nodes[roots[0]]:undefined,b=unionBounds(roots.map(id=>nodeBounds(doc.nodes[id],worldMatrix(doc,id))));
 const point=(x:number,y:number)=>n?transformPoint(worldMatrix(doc,n.id),{x:n.width*x,y:n.height*y}):{x:b.x+b.width*x,y:b.y+b.height*y};
 const blocked=roots.some(id=>{const n=doc.nodes[id],p=doc.nodes[n.parentId];return p?.layout&&p.layout.mode!=='none'&&n.layoutItem?.position!=='absolute';});
 return <section className={styles.propertySection}><h3>旋转中心</h3><label className={styles.checkField}><input type="checkbox" checked={!!pivot} disabled={!!blocked} onChange={e=>change(e.target.checked?point(.5,.5):undefined)}/>自定义旋转中心</label>{pivot&&<><div className={styles.pivotGrid}>{[0,.5,1].flatMap((y,row)=>[0,.5,1].map((x,col)=><button key={row*3+col} aria-label={'旋转中心 '+['左上','上中','右上','左中','中心','右中','左下','下中','右下'][row*3+col]} onClick={()=>change(point(x,y))}>•</button>))}</div><div className={styles.fieldGrid}><Field label="旋转中心 X" value={pivot.x} min={-1000000} max={1000000} onChange={x=>change({...pivot,x})}/><Field label="旋转中心 Y" value={pivot.y} min={-1000000} max={1000000} onChange={y=>change({...pivot,y})}/></div><Field label="绕中心旋转 °" value={0} min={-360} max={360} onChange={rotate}/><p className={styles.help}>拖动十字移动中心，拖动上方圆点旋转；Shift 按 15° 步进。切换选区后恢复默认中心。</p><button onClick={()=>change(undefined)}>恢复默认中心</button></>}{blocked&&<p className={styles.help}>自动布局中的图层需先切换为绝对定位。</p>}</section>;
}
