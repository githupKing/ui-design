import {useMemo,useState} from 'react';
import {copyText} from '@design/shared-ui';
import {baseColor,contrast,generatePalette,hex,paletteTargets,schemes,type Scheme} from '../../../../packages/editor-core/src/tool-colors';
import {swatchGraphic} from '../../../../packages/editor-core/src/tool-graphics';
import {attempt} from './ToolFields';
import type {ToolProps} from './common';
import s from './official.module.css';

export function PaletteTool({doc,selection,apply,canEdit}:ToolProps){
  const [value,set]=useState(()=>baseColor(doc,selection[0])),[scheme,choose]=useState<Scheme>('analogous');
  const [prefix,name]=useState('主题色'),[index,select]=useState(2),[status,notify]=useState('');
  const count=useMemo(()=>paletteTargets(doc,selection).length,[doc,selection]);
  const {value:colors,error}=attempt(()=>generatePalette(value,scheme)),color=colors?.[index];
  async function copy(text:string){notify(await copyText(text)?'已复制到剪贴板':'复制失败，请手动复制色值');}
  function change(v:string,kind:Scheme=scheme){
    set(v);choose(kind);notify('');
    const result=attempt(()=>generatePalette(v,kind).indexOf(hex(v)));
    select(result.value??2);
  }
  return <>
    <div className={s.scroll}>
      <div className={s.row}>
        <label>基准色<input type="color" value={attempt(()=>hex(value)).value||'#3567F6'} onChange={e=>change(e.target.value)}/></label>
        <input aria-label="基准色 HEX" value={value} size={9} maxLength={7} onChange={e=>change(e.target.value)}/>
        <select aria-label="配色方式" value={scheme} onChange={e=>change(value,e.target.value as Scheme)}>
          {Object.entries(schemes).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>
        <button disabled={!selection.length} onClick={()=>change(baseColor(doc,selection[0]))}>取选区颜色</button>
      </div>
      {colors&&color?<><div className={s.swatches}>
        {colors.map((c,i)=><button key={i} aria-pressed={i===index} onClick={()=>{notify('');select(i);}}>
          <span style={{backgroundColor:c}}/><code>{c}</code></button>)}
      </div>
      <div className={s.row}>
        {['#FFFFFF','#000000'].map(c=><div className={s.sample} key={c} style={{backgroundColor:color,color:c}}>
          <b>Aa</b> {c==='#FFFFFF'?'白字':'黑字'}对比度 {contrast(color,c).toFixed(2)} ∶ 1
        </div>)}
      </div>
      <div className={s.line}>
        <button onClick={()=>copy(color)}>复制 HEX</button>
        <button onClick={()=>copy(':root {\n'+colors.map((c,i)=>'  --color-'+(i+1)*100+': '+c+';').join('\n')+'\n}')}>复制 CSS 变量</button>
        <span role="status">{status}</span>
      </div>
      <div className={s.line}>
        <label>样式组名<input maxLength={80} value={prefix} onChange={e=>name(e.target.value)}/></label>
        <button disabled={!canEdit||!prefix.trim()} onClick={()=>apply({kind:'styles',colors,prefix})}>保存为文件样式</button>
      </div></>:<div role="alert" className={s.error}>{error}</div>}
      <p>点击色块选择颜色。仅更新可编辑的纯色填充或文字，保留样式绑定、渐变及图片。</p>
    </div>
    <div className={s.actions}><span>选中 {selection.length} 个图层 · 可应用 {count} 个</span>
      <button disabled={!colors||!canEdit} onClick={()=>colors&&apply({kind:'graphic',scene:swatchGraphic(colors)})}>插入色卡</button>
      <button className={s.primary} disabled={!canEdit||!count||!color} onClick={()=>color&&apply({kind:'color',color})}>应用颜色</button>
    </div>
  </>;
}
