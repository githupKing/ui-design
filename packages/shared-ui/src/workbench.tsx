import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReadonlyDocumentStore, DocumentStore } from '@design/editor-core';
import { createRenderer } from '@design/renderer-konva';
import { inspectNode, toCSS } from '@design/inspector';
import styles from './workbench.module.css';
export function CanvasWorkbench({ store, commands, status, onInspect }: {
  store: ReadonlyDocumentStore; commands?: Pick<DocumentStore, 'updateGeometry' | 'undo' | 'redo'>;
  status: string; onInspect?: () => void;
}) {
  const scene = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [selected, setSelected] = useState<string | null>('rect_button');
  const [copyMessage, setCopyMessage] = useState('');
  const canvas = useRef<HTMLDivElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer>>();
  const [manualCopy, setManualCopy] = useState(false);
  const node = selected ? scene.nodes[selected] : undefined;
  const css = node ? toCSS(scene, node.id) : '';
  useEffect(() => {
    renderer.current = createRenderer(canvas.current!, { editable: Boolean(commands), onSelect: setSelected,
      onMove: commands ? (id, x, y) => commands.updateGeometry(id, { x, y }) : undefined });
    return () => { renderer.current?.destroy(); renderer.current = undefined; };
  }, [store, commands]);
  useEffect(() => { renderer.current?.render(scene, selected); }, [scene, selected, store, commands]);
  return <section className={styles.workbench}>
    <header className={styles.toolbar}><strong>{commands ? '编辑器' : '只读查看器'}</strong><span>{status}</span>
      {commands && <><button onClick={() => commands.undo()}>撤销</button><button onClick={() => commands.redo()}>重做</button><button onClick={onInspect}>查看保存结果</button></>}
    </header>
    <aside className={styles.layers}><h2>图层</h2>{Object.values(scene.nodes).map(item =>
      <button key={item.id} className={selected === item.id ? styles.active : ''} onClick={() => setSelected(item.id)}>{item.name}</button>)}</aside>
    <div className={styles.canvas} ref={canvas} aria-label={commands ? '可编辑画布' : '只读画布'}/>
    <aside className={styles.inspector}><h2>开发参数</h2>{node ? <>
      <strong>{node.name}</strong><dl>{(['x', 'y', 'width', 'height'] as const).map(key => <div key={key}><dt>{key}</dt><dd>{commands ? <input
        key={node.id + key + node[key]} aria-label={key} type="number" step="1" defaultValue={node[key]}
        onBlur={event => { const raw = event.currentTarget.value; const value = Number(raw); if (raw && Number.isFinite(value)) {
          try { commands.updateGeometry(node.id, { [key]: value }); setCopyMessage(''); } catch { setCopyMessage('尺寸或坐标超出允许范围'); event.currentTarget.value = String(node[key]); }
        } }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/> : node[key]}<span> px</span></dd></div>)}</dl>
      <pre><code>{css}</code></pre><button onClick={async () => {
        try { await navigator.clipboard.writeText(css); setCopyMessage('CSS 已复制'); } catch { setManualCopy(true); setCopyMessage('请选择下方内容手动复制'); }
      }}>复制 CSS</button><button onClick={async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(inspectNode(scene, node.id), null, 2)); setCopyMessage('JSON 已复制'); }
        catch { setCopyMessage('剪贴板不可用，可复制下面的参数'); setManualCopy(true); }
      }}>复制参数 JSON</button>
      {manualCopy && <textarea aria-label="手动复制参数" readOnly value={css + '\n\n' + JSON.stringify(inspectNode(scene, node.id), null, 2)} onFocus={event => event.currentTarget.select()}/>}
      <p role="status">{copyMessage}</p>
    </> : <p>选择图层查看参数。</p>}</aside>
  </section>;
}
