import {Component, type ErrorInfo, type ReactNode} from 'react';
import {clientErrorDiagnostics, recordClientError} from './client-errors';
import {copyText} from './copy';
import styles from './error-boundary.module.css';

interface Props {
  children: ReactNode;
  context?: string;
}

interface State {
  error?: Error;
  componentStack?: string;
  copied?: boolean;
}

/** Keep a render failure inside the shell instead of leaving a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return {error};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({componentStack: info.componentStack || ''});
    recordClientError(error, 'react:' + (this.props.context || 'ui'));
  }

  private copy = async () => {
    const copied = await copyText(clientErrorDiagnostics(this.state.error, this.state.componentStack));
    this.setState({copied});
  };

  render() {
    const {error, componentStack, copied} = this.state;
    if (!error) return this.props.children;
    const context = this.props.context || '页面';
    return (
      <main className={styles.screen} role="alert">
        <section className={styles.card}>
          <span className={styles.brand}>界舟设计</span>
          <h1>{context}遇到问题</h1>
          <p className={styles.lead}>
            当前界面未能继续渲染，错误已记录在本标签页。云端和本机草稿不会因此被覆盖，刷新后可继续处理。
          </p>
          <pre className={styles.message}>{error.message || '未知错误'}</pre>
          <div className={styles.actions}>
            <button className={styles.primary} onClick={() => location.reload()}>重新加载</button>
            <button onClick={() => void this.copy()}>{copied ? '已复制诊断信息' : '复制诊断信息'}</button>
            <button onClick={() => { location.href = '/files'; }}>返回工作台</button>
          </div>
          <details className={styles.details}>
            <summary>技术详情</summary>
            <pre>{componentStack || error.stack || '没有可用的堆栈'}</pre>
          </details>
        </section>
      </main>
    );
  }
}
