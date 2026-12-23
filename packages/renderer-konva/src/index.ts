import {fontFamilyCSS} from '@design/document';
import {paintShape} from './appearance';
import {renderTransform} from '@design/editor-core';
export * from './svg-archive';
export * from './export-plan';
export * from './export-archive';
export * from './export-presets';
export * from './pdf';
export * from './vector-pdf';
import Konva from 'konva';
import { resolveNode, type DesignDocument } from '@design/document';
export * from './designer';
export { measureTextHeight, measureTextWidth, measureListIndent, layoutText } from './text-layout';
export { frameSVG, selectionSVG } from './svg';
export interface RendererOptions {
  editable: boolean; onSelect(id: string | null): void;
  onMove?: (id: string, x: number, y: number) => void;
}
export function createRenderer(container: HTMLDivElement, options: RendererOptions) {
  const stage = new Konva.Stage({ container, width: 600, height: 600 });
  const scene = new Konva.Layer(), selection = new Konva.Layer({ listening: false });
  stage.add(scene, selection);
  const index = new Map<string, Konva.Group>();
  let document: DesignDocument | undefined, selected: string | null = null;
  const resize = () => {
    stage.size({ width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight) });
    const root = document && document.nodes[document.pages[0].children[0]];
    if (root) {
      const scale = Math.max(.05, Math.min(1, (stage.width() - 80) / root.width, (stage.height() - 80) / root.height));
      stage.scale({ x: scale, y: scale });
      stage.position({ x: (stage.width() - root.width * scale) / 2 - root.x * scale, y: (stage.height() - root.height * scale) / 2 - root.y * scale });
    }
    stage.batchDraw();
  };
  const observer = new ResizeObserver(resize); observer.observe(container);
  stage.on('click tap', event => { if (event.target === stage) options.onSelect(null); });
  function drawSelection() {
    selection.destroyChildren();
    if (selected && index.has(selected)) {
      const group = index.get(selected)!;
      const rect = group.getClientRect({ relativeTo: stage });
      selection.add(new Konva.Rect({ ...rect, stroke: '#6256dc', strokeWidth: 1.5 / stage.scaleX(), fillEnabled: false }));
    }
    selection.batchDraw();
  }
  function render(next: DesignDocument, selectionId: string | null) {
    document = next; selected = selectionId;
    scene.destroyChildren(); index.clear();
    function add(id: string, parent: Konva.Container, ancestorLocked = false) {
      const n = resolveNode(next, id);
      const locked = ancestorLocked || n.locked;
      const group = new Konva.Group({ id, ...renderTransform(n), opacity: n.opacity, visible: n.visible,
        draggable: options.editable && !locked, name: 'design-node' });
      if (n.type === 'frame' && n.clipContent) group.clip({ x: 0, y: 0, width: n.width, height: n.height });
      index.set(id, group); parent.add(group);
      const sw = Math.min(n.paint.strokeWidth, n.width / 2, n.height / 2);
      const paint = { fill: n.paint.fill, stroke: n.paint.stroke, strokeWidth: sw };
      if(n.ellipseArc)paintShape(group,n);
      else if (n.type === 'ellipse') group.add(new Konva.Ellipse({ ...paint, x: n.width / 2, y: n.height / 2, radiusX: (n.width - sw) / 2, radiusY: (n.height - sw) / 2 }));
      else if (n.type === 'line') group.add(new Konva.Line({ points: [0, 0, n.width, 0], stroke: n.paint.stroke, strokeWidth: n.paint.strokeWidth }));
      else if (n.type === 'text' && n.text) group.add(new Konva.Text({ width: n.width, height: n.height, text: n.text.content,
        fontFamily: fontFamilyCSS(n.text.fontFamily), fontSize: n.text.fontSize, fontStyle: String(n.text.fontWeight),
        lineHeight: n.text.lineHeight / n.text.fontSize, letterSpacing: n.text.letterSpacing, align: n.text.align, fill: n.text.color }));
      else if (n.type === 'image') group.add(new Konva.Text({ width: n.width, height: n.height, text: '图片资源接口待接入', fontSize: 16, fill: '#7b8192' }));
      else if (n.type !== 'group') group.add(new Konva.Rect({ ...paint, x: sw / 2, y: sw / 2, width: Math.max(0, n.width - sw), height: Math.max(0, n.height - sw), cornerRadius: Math.max(0, n.paint.radius - sw / 2) }));
      group.on('mousedown touchstart', event => { event.cancelBubble = true; if (!options.editable || !locked) options.onSelect(id); });
      group.on('dragstart', event => { event.cancelBubble = true; });
      group.on('dragend', event => { event.cancelBubble = true; options.onMove?.(id, group.x(), group.y()); });
      n.children.forEach(child => add(child, group, locked));
    }
    next.pages[0].children.forEach(id => add(id, scene));
    resize(); drawSelection();
  }
  return { render, destroy() { observer.disconnect(); stage.destroy(); index.clear(); } };
}

export type {PathEditMode,PathEditState,PathConfiguration} from './path-tools';
