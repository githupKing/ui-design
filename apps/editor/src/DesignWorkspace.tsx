import {DesignerCommands} from '@design/editor-core';
import {clearSessionFonts} from './session-fonts';
import {useEffect,useRef,useState,type ComponentProps} from 'react';
import type {WorkspaceMode,DesignFocus} from '@design/shared-ui';
import {validDesignFocus} from '../../../packages/editor-core/src/design-overview';
import {readDesignFocus,replaceDesignAddress} from '../../../packages/editor-core/src/design-address';
import {Designer} from './Designer';
import {SourceFileDialog} from './SourceFileDialog';
import {Viewer} from '../../viewer/src/Viewer';
import {DesignOverview} from './DesignOverview';

type Props=ComponentProps<typeof Designer>&{readOnly?:boolean;version?:number;refresh?:()=>void;viewer?:Pick<ComponentProps<typeof Viewer>,'onComments'|'commentLocation'|'onCommentPin'>};
export function DesignWorkspace({readOnly=false,version=0,refresh=()=>{},viewer,...props}:Props){
 useEffect(()=>()=>clearSessionFonts(props.store),[props.store]);
 const params=new URLSearchParams(location.search),initial=params.get('mode');
 const [mode,setMode]=useState<WorkspaceMode>(()=>initial==='dev'||initial==='edit'?initial:props.initialComments?'edit':props.cloud?'overview':'edit');
 const focus=useRef<DesignFocus>(readDesignFocus(props.store.getSnapshot(),location.search));
 const canEdit=!readOnly;
 const [exportLocal,setExportLocal]=useState(false);
 function change(next:WorkspaceMode,value=focus.current){
  if(next==='edit'&&!canEdit)return;
  focus.current=validDesignFocus(props.store.getSnapshot(),value);setMode(next);
  replaceDesignAddress(focus.current,next);
  props.onPresence?.({pageId:focus.current.pageId,x:0,y:0,selection:focus.current.selection,active:false});
 }
 const controls={initialFocus:validDesignFocus(props.store.getSnapshot(),focus.current),onFocus:(f:DesignFocus)=>{focus.current=f;props.onFocus?.(f);},onMode:change,canEdit};
 if(mode==='overview')return <DesignOverview store={props.store} images={props.assets} title={props.title} status={props.status} canEdit={canEdit} navigate={props.bridge.navigate} change={change} open={value=>change(canEdit?'edit':'dev',value)}/>;
 if(mode==='dev'||readOnly)return <><Viewer directoryKey={props.fileId&&props.bridge.getUserId?.()?JSON.stringify([props.bridge.getUserId(),props.fileId]):undefined} localDraft={!props.cloud} onExportLocal={!props.cloud&&canEdit?()=>setExportLocal(true):undefined} store={props.store} images={props.assets} name={props.title} version={version} status={props.status} bridge={props.bridge} refresh={refresh} onHistory={props.onHistory} onShare={props.onShare} onMembers={props.onMembers} onlineCount={props.cloud?(props.peers?.length??0)+1:undefined} updateDevelopment={canEdit?(ids,status)=>new DesignerCommands(props.store).developmentDetails(ids,status):undefined} commentPins={props.commentPins} {...viewer} {...controls}/>
  {exportLocal&&<SourceFileDialog scene={props.store.getSnapshot()} assets={props.assets} title={props.title} close={()=>setExportLocal(false)}/>}</>;
 return <Designer {...props} {...controls}/>;
}
