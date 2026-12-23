import './public-path';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary, installClientErrorReporting, createRemoteClientErrorReporter, setClientErrorReporter, type EditorBridge } from '@design/shared-ui';
import { installBundledFontEvents } from '../../../packages/shared-ui/src/bundled-fonts';
let removeFontEvents: (() => void) | undefined;
import { App } from './App';
import { createRuntime } from './runtime';
declare const __DESIGN_PRODUCTION__:boolean;
let root: Root | undefined, runtime: ReturnType<typeof createRuntime> | undefined;
installClientErrorReporting();
setClientErrorReporter(createRemoteClientErrorReporter('/api/v1/client-errors'));

export async function bootstrap() {}
export async function mount(props: EditorBridge) {
  if (root) throw new Error('Micro application already mounted');
  const target = props.container.querySelector<HTMLElement>('[data-micro-root]');
  if (!target) throw new Error('Micro application mount target missing');
  runtime = createRuntime(); root = createRoot(target);
  removeFontEvents = installBundledFontEvents();
  root.render(<ErrorBoundary context="编辑器"><BrowserRouter basename={props.basename}><App bridge={props}/></BrowserRouter></ErrorBoundary>);
}
export async function unmount() {
  try { root?.unmount(); } finally {
    removeFontEvents?.(); removeFontEvents = undefined;
    root = undefined; runtime?.dispose(); runtime = undefined;
  }
}
if (!window.__POWERED_BY_QIANKUN__) {
  const target = document.querySelector('[data-micro-root]');
  if (target) { const link = document.createElement('a'); link.href = __DESIGN_PRODUCTION__ ? '/login?next=%2Feditor%2Flocal' : 'http://localhost:3000/editor/demo'; link.textContent = '登录界舟设计，进入编辑器'; target.append(link); }
}
