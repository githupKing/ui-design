import type {DesignDocument} from '@design/document';
import {validDesignFocus,type DesignFocus} from './design-overview';

export function readDesignFocus(doc:DesignDocument,search:string){
 const params=new URLSearchParams(search);
 return validDesignFocus(doc,{pageId:params.get('page')||'',selection:params.getAll('node')});
}

/** A selection is a replaceable location within a file, never a new navigation. */
export function designAddress(href:string,focus:Pick<DesignFocus,'pageId'|'selection'>,mode?:string){
 const url=new URL(href),params=url.searchParams;
 // The version comparison dialog owns its own node parameter.
 if(params.has('compare'))return;
 if(mode)params.set('mode',mode);
 params.set('page',focus.pageId);
 params.delete('node');
 // A select-all in a large file must not produce a URL the server rejects.
 const ids=focus.selection;
 if(ids.length<=100)for(const id of ids)params.append('node',id);
 if(ids.length>100||url.search.length>6000){
  params.delete('node');
  if(ids.length)params.append('node',ids[ids.length-1]);
 }
 return url.pathname+url.search+url.hash;
}

export function replaceDesignAddress(focus:Pick<DesignFocus,'pageId'|'selection'>,mode?:string){
 const next=designAddress(location.href,focus,mode);
 if(next&&next!==location.pathname+location.search+location.hash)window.history.replaceState(window.history.state,'',next);
}
