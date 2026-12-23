import type {DesignNode} from '@design/document';
import styles from './text-snapshot.module.css';

export function TextSnapshot({text,content,length,copy}:{
 text:NonNullable<DesignNode['text']>;content:string;
 length:(amount:number,font:boolean)=>string;copy?:(value:string,label:string)=>void;
}){
 const transformed=content!==text.content;
 const field=(name:string,value:string)=><div>
   <span>{name}</span>{copy?<button type="button" aria-label={'复制 '+name} title={'复制 '+name} onClick={()=>copy(value,name)}>{value}</button>:<output>{value}</output>}
 </div>;
 return <section className={styles.snapshot} aria-label="文字与内容">
   <div className={styles.actions}><h3>文字</h3>
     {copy&&<button type="button" onClick={()=>copy(text.content,'文本')}>{transformed?'复制原文':'复制文本内容'}</button>}
     {copy&&transformed&&<button type="button" onClick={()=>copy(content,'显示文字')}>复制显示文字</button>}
   </div>
   <div className={styles.content} tabIndex={0} aria-label="显示文字">{content}</div>
   <div className={styles.fields}>
     {field('字体',text.fontFamily)}{field('字号',length(text.fontSize,true))}
     {field('行高',length(text.lineHeight,true))}{field('字重',String(text.fontWeight))}
     {!copy&&<div><span>字色</span><output><i className={styles.swatch} style={{backgroundColor:text.color}}/>{text.color}</output></div>}
   </div>
 </section>;
}
