import type {LayerRow} from '../../../packages/editor-core/src/layer-rows';
import styles from './designer.module.css';

export function ScrollGroupHeading({row}:{row:LayerRow&{top:number}}){
 if(!row.heading)return null;
 return <div role="heading" aria-level={3} data-scroll-group={row.heading} className={styles.scrollGroup}
    style={{top:row.top,paddingLeft:12+row.depth*14}}>
   {{fixed:'固定内容',sticky:'吸顶内容',scroll:'滚动内容'}[row.heading]}<span>{row.size}</span>
 </div>;
}
