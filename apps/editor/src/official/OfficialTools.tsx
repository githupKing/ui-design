import {useMemo,useRef,useState} from 'react';
import {canFillImage} from '@design/document';
import {isLocked} from '@design/editor-core/geometry';
import {instanceRoot} from '../../../../packages/editor-core/src/components';
import {officialTools,type OfficialTool} from '../../../../packages/editor-core/src/official-tools';
import {Modal} from '../Modal';
import {message,type ToolAction,type ToolProps,type ActionSource} from './common';
import {IconGallery,ImageGallery} from './Galleries';
import {Samples} from './Samples';
import {ImageTool} from './ImageTool';
import {SVGTool} from './SVGTool';
import {QRTool,ChartTool} from './GraphicTools';
import {RenameTool,AuditTool} from './LayerTools';
import {TranslateTool} from './TranslateTool';
import {PaletteTool} from './PaletteTool';
import s from './official.module.css';

const panels={
  icons:IconGallery,images:ImageGallery,samples:Samples,svg:SVGTool,
  cutout:(tools:ToolProps)=><ImageTool {...tools} cutout/>,
  compress:(tools:ToolProps)=><ImageTool {...tools} cutout={false}/>,
  qr:QRTool,rename:RenameTool,audit:AuditTool,translate:TranslateTool,charts:ChartTool,palette:PaletteTool
} satisfies Record<OfficialTool,React.ComponentType<ToolProps>>;

type Props=Omit<ToolProps,'apply'|'targets'>&{onApply:(action:ToolAction)=>Promise<void>;installed:()=>void;close:()=>void};
export function OfficialTools({onApply,installed,close,...props}:Props){
  const [active,setActive]=useState<OfficialTool>('icons'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const pending=useRef(false),{doc,selection,canEdit}=props;
  const targets=useMemo(()=>selection.length&&selection.every(id=>{
    const n=doc.nodes[id];return n&&(n.assetId||canFillImage(n))&&!isLocked(doc,id)&&!instanceRoot(doc,id);
  })?selection:[],[doc,selection]);
  const Panel=panels[active];
  const current=officialTools.find(t=>t.id===active)!;
  const apply=async (source:ActionSource)=>{
    if(pending.current||!canEdit)return;
    pending.current=true;setError('');setBusy(true);
    try{await onApply(typeof source==='function'?await source():source);}
    catch(e){setError(message(e));}finally{pending.current=false;setBusy(false);}
  };
  const tools={...props,targets,apply};
  const dismiss=()=>{if(!pending.current)close();};
  return <Modal label="官方工具" close={dismiss}>
    <div className={s.tools}>
      <div className={s.nav}>
        <strong>界舟官方工具</strong>
        {officialTools.map(t=><button key={t.id} disabled={busy} aria-pressed={active===t.id} title={t.description} onClick={()=>{setError('');setActive(t.id);}}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={t.icon}/></svg>{t.name}
        </button>)}
        <button className={s.installed} onClick={installed} disabled={busy}>已安装插件<span aria-hidden="true">›</span></button>
      </div>
      <div className={s.panel}>
        <div className={s.heading}><strong>{current.name}</strong>
          <span>{!canEdit?'只读模式':busy?'正在应用…':''}</span>
          <button aria-label="关闭官方工具" disabled={busy} onClick={dismiss}>×</button>
        </div>
        {error&&<div role="alert" className={s.error}>{error}</div>}
        <fieldset className={s.body} disabled={busy} key={active}>
          <Panel {...tools}/>
        </fieldset>
      </div>
    </div>
  </Modal>;
}
