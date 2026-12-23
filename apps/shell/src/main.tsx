import { ErrorBoundary, installClientErrorReporting, createRemoteClientErrorReporter, setClientErrorReporter } from '@design/shared-ui';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
const target = document.getElementById('shell-root');
if (!target) throw new Error('Shell root missing');
installClientErrorReporting();
setClientErrorReporter(createRemoteClientErrorReporter('/api/v1/client-errors'));
createRoot(target).render(<ErrorBoundary context="工作台"><BrowserRouter><App/></BrowserRouter></ErrorBoundary>);
