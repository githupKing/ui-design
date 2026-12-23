import { registerMicroApps, start, addGlobalUncaughtErrorHandler } from 'qiankun';
import type { EditorBridge, ViewerBridge, ShareCredential } from '@design/shared-ui';
declare const __DESIGN_PRODUCTION__: boolean;
declare const __DESIGN_EDITOR_ENTRY__:string;
declare const __DESIGN_VIEWER_ENTRY__:string;
let started = false;
export type DesignMicroApp='design-editor'|'design-viewer';
export type MicroLoadingState='loading'|'ready'|'error';
const loadingStates:Partial<Record<DesignMicroApp,MicroLoadingState>>={};
let loadingReporter:(name:DesignMicroApp,state:MicroLoadingState)=>void=()=>{};
function reportLoading(name:string,state:MicroLoadingState){if(name!=='design-editor'&&name!=='design-viewer')return;loadingStates[name]=state;loadingReporter(name,state);}
export function startMicroApps(common: Pick<EditorBridge, 'navigate' | 'registerLeaveGuard' | 'notify'>, canEdit:()=>boolean, onLoading:(name:DesignMicroApp,state:MicroLoadingState)=>void) {
  loadingReporter=onLoading;for(const name of ['design-editor','design-viewer'] as const){const state=loadingStates[name];if(state)onLoading(name,state);}
  if (started) return;
  if (!document.querySelector('#micro-container')) throw new Error('Persistent micro container is missing');
  started = true;
  function shareCredential(): ShareCredential | null {
    const shareId = location.pathname.match(/^\/view\/([^/]+)/)?.[1];
    if (!shareId) return null;
    const key = 'design.share.' + shareId;
    const token = new URLSearchParams(location.hash.slice(1)).get('token');
    if (token) {
      sessionStorage.setItem(key, token);
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    const saved = sessionStorage.getItem(key); return saved ? { shareId, token: saved } : null;
  }
  const base = { ...common, apiBase: '/api/v1' };
  const editor: Omit<EditorBridge, 'container'> = { ...base, basename: '/editor', mode: 'edit', getAccessToken: () => sessionStorage.getItem('design.accessToken'),getUserId:()=>{try{return JSON.parse(sessionStorage.getItem('design.user')||'null')?.id||null;}catch{return null;}} };
  const viewer: Omit<ViewerBridge, 'container'> = { ...base, basename: '/view', mode: 'view', getShareCredential: shareCredential };
  registerMicroApps<Omit<EditorBridge, 'container'> | Omit<ViewerBridge, 'container'>>([
    { name: 'design-editor', entry: __DESIGN_PRODUCTION__ ? '/micro/editor/index.html' : typeof __DESIGN_EDITOR_ENTRY__==='string'?__DESIGN_EDITOR_ENTRY__:'http://localhost:7101/',
      container: '#micro-container', activeRule: loc => canEdit() && /^\/editor(?:\/|$)/.test(loc.pathname), props: editor },
    { name: 'design-viewer', entry: __DESIGN_PRODUCTION__ ? '/micro/viewer/index.html' : typeof __DESIGN_VIEWER_ENTRY__==='string'?__DESIGN_VIEWER_ENTRY__:'http://localhost:7102/',
      container: '#micro-container', activeRule: loc => /^\/view(?:\/|$)/.test(loc.pathname), props: viewer },
  ],{beforeLoad:async app=>reportLoading(app.name,'loading'),beforeMount:async app=>reportLoading(app.name,'loading'),afterMount:async app=>reportLoading(app.name,'ready')});
  addGlobalUncaughtErrorHandler(() => {const name=location.pathname.startsWith('/view/')?'design-viewer':'design-editor';if(loadingStates[name]!=='ready')reportLoading(name,'error');common.notify('设计页面加载失败，请刷新后重试。', 'error');});
  start({ singular: true, sandbox: true, prefetch: false });
}
