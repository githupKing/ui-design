import {assertDocument,type DesignDocument,type DesignNode,type LayoutItem} from '@design/document';
import {makeNode,newUUID} from '../designer-commands';
import type {ImportResult} from './types';

type Json = Record<string, any>;
const MAX_NODES = 10000;
const componentTypes = new Set(['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION']);

function color(value: Json | undefined, fallback = '#00000000') {
  if (!value) return fallback;
  const channel = (raw: unknown) => Math.round(Math.max(0, Math.min(1, Number(raw) || 0)) * 255);
  const alpha = value.a === undefined ? 1 : Math.max(0, Math.min(1, Number(value.a) || 0));
  return '#' + [value.r, value.g, value.b].map(channel).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase() + Math.round(alpha * 255).toString(16).padStart(2, '0').toUpperCase();
}

function solidFill(fills: unknown) {
  if (!Array.isArray(fills)) return undefined;
  return fills.find((fill: Json) => fill?.visible !== false && fill?.type === 'SOLID' && fill.color);
}

function layoutPadding(node: Json): [number, number, number, number] {
  const value = (key: string) => Math.max(0, Number(node[key]) || 0);
  return [value('paddingTop'), value('paddingRight'), value('paddingBottom'), value('paddingLeft')];
}

function counterAlignment(value: string | undefined): 'start' | 'center' | 'end' | 'stretch' {
  return ({MIN: 'start', CENTER: 'center', MAX: 'end', BASELINE: 'start'} as Record<string, 'start' | 'center' | 'end'>)[value || 'MIN'] || 'start';
}
function primaryAlignment(value: string | undefined): 'start' | 'center' | 'end' | 'space-between' {
  return ({MIN: 'start', CENTER: 'center', MAX: 'end', SPACE_BETWEEN: 'space-between'} as Record<string, 'start' | 'center' | 'end' | 'space-between'>)[value || 'MIN'] || 'start';
}

function itemFor(node: Json): LayoutItem {
  return {
    position: 'flow',
    widthMode: node.layoutGrow === 1 || node.layoutSizingHorizontal === 'FILL' ? 'fill' : 'fixed',
    heightMode: node.layoutSizingVertical === 'FILL' ? 'fill' : 'fixed',
    minWidth: 0, maxWidth: 100000, minHeight: 0, maxHeight: 100000, grow: Math.max(0.001, Number(node.layoutGrow) || 0),
  };
}

export function importFigmaJson(value: unknown, title = 'Figma JSON'): ImportResult {
  const root = (value && typeof value === 'object' && 'document' in value ? (value as Json).document : value) as Json;
  if (!root || typeof root !== 'object' || typeof root.type !== 'string') throw new Error('不是可识别的 Figma JSON');
  const pages = root.type === 'DOCUMENT' ? (Array.isArray(root.children) ? root.children.filter((child: Json) => child?.type === 'CANVAS') : []) : [];
  if (!pages.length && !['CANVAS', ...componentTypes].includes(root.type)) throw new Error('Figma JSON 没有页面或画板');
  const warnings: string[] = [];
  const scene: DesignDocument = {schemaVersion: 3, pages: [], nodes: {}, styles: {}};
  let count = 0;
  const add = (node: DesignNode, parentId: string) => {
    if (++count > MAX_NODES) throw new Error('Figma 图层超过 10000 个');
    scene.nodes[node.id] = node;
    scene.nodes[parentId]?.children.push(node.id);
  };
  const convert = (node: Json, parentId: string, parentX = 0, parentY = 0) => {
    if (!node || typeof node !== 'object' || node.visible === false) return;
    const type = String(node.type || ''), name = String(node.name || type || '图层').slice(0, 120);
    const box = node.absoluteBoundingBox || {};
    const x = Number.isFinite(Number(box.x)) ? Number(box.x) - parentX : 0;
    const y = Number.isFinite(Number(box.y)) ? Number(box.y) - parentY : 0;
    const width = Math.max(0, Number(box.width) || Number(node.size?.x) || 0), height = Math.max(0, Number(box.height) || Number(node.size?.y) || 0);
    if (type === 'CANVAS') return;
    if (type === 'BOOLEAN_OPERATION') warnings.push('布尔运算按组导入：' + name);
    if (type === 'INSTANCE') warnings.push('组件实例按静态容器导入：' + name);
    if (type === 'COMPONENT') warnings.push('组件按画板/组导入，实例关系未还原：' + name);
    let designType: DesignNode['type'];
    if (type === 'GROUP' || type === 'BOOLEAN_OPERATION') designType = 'group';
    else if (type === 'TEXT') designType = 'text';
    else if (type === 'ELLIPSE') designType = 'ellipse';
    else if (type === 'LINE') designType = 'line';
    else if (type === 'RECTANGLE' || type === 'IMAGE' || type === 'VECTOR' || type === 'STAR' || type === 'POLYGON') designType = 'rect';
    else if (componentTypes.has(type)) designType = 'frame';
    else if (Array.isArray(node.children)) designType = 'group';
    else { warnings.push('未支持的 Figma 图层类型：' + type + ' / ' + name); return; }
    if (type === 'VECTOR' || type === 'STAR' || type === 'POLYGON') warnings.push('矢量图形按矩形近似：' + name);
    const nodeOut = makeNode(designType, parentId, {x, y, width, height});
    nodeOut.name = name;
    const opacity = Number(node.opacity);
    nodeOut.opacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
    nodeOut.visible = node.visible !== false;
    nodeOut.locked = node.locked === true;
    const rotation = Number(node.rotation);
    if (Number.isFinite(rotation) && rotation) {
      nodeOut.rotation = Math.round(rotation * 180 / Math.PI * 100) / 100;
      warnings.push('旋转按 Figma 弧度近似：' + name);
    }
    if (type === 'TEXT') {
      const style = node.style || {}, fill = solidFill(node.fills);
      nodeOut.text = {
        content: String(node.characters ?? ''),
        fontFamily: String(style.fontFamily || 'Inter'),
        fontSize: Math.max(1, Number(style.fontSize) || 14),
        fontWeight: Number(style.fontWeight) || 400,
        lineHeight: Math.max(1, Number(style.lineHeightPx) || (Number(style.fontSize) || 14) * 1.45),
        letterSpacing: Number(style.letterSpacing) || 0,
        align: ({LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify'} as Record<string, 'left' | 'center' | 'right' | 'justify'>)[style.textAlignHorizontal] || 'left',
        color: fill ? color(fill.color) : '#000000FF',
      };
      nodeOut.textAutoHeight = node.textAutoResize === 'HEIGHT';
      nodeOut.textAutoWidth = node.textAutoResize === 'WIDTH_AND_HEIGHT';
      nodeOut.paint.fill = '#00000000';
    } else {
      const fill = solidFill(node.fills);
      if (fill) nodeOut.paint.fill = color(fill.color);
      else if (node.backgroundColor) nodeOut.paint.fill = color(node.backgroundColor);
      if (Array.isArray(node.fills) && node.fills.some((item: Json) => item?.visible !== false && item?.type === 'IMAGE')) warnings.push('图片填充未下载资源，仅保留布局：' + name);
      if (Array.isArray(node.fills) && node.fills.filter((item: Json) => item?.visible !== false).length > 1) warnings.push('多填充仅导入首个纯色：' + name);
      const stroke = Array.isArray(node.strokes) ? node.strokes.find((item: Json) => item?.visible !== false && item?.type === 'SOLID' && item.color) : undefined;
      if (stroke) { nodeOut.paint.stroke = color(stroke.color); nodeOut.paint.strokeWidth = Math.max(0, Number(node.strokeWeight) || 0); }
      if (Array.isArray(node.strokeDashes) && node.strokeDashes.length) warnings.push('虚线描边未导入：' + name);
      const radius = Number(node.cornerRadius);
      if (Number.isFinite(radius) && radius > 0) nodeOut.paint.radius = radius;
      else if (Array.isArray(node.rectangleCornerRadii)) nodeOut.paint.cornerRadii = node.rectangleCornerRadii.slice(0, 4).map((v: unknown) => Math.max(0, Number(v) || 0)) as [number, number, number, number];
      if (node.clipsContent) nodeOut.clipContent = true;
    }
    if (node.layoutMode === 'HORIZONTAL' || node.layoutMode === 'VERTICAL') {
      nodeOut.layout = {
        mode: node.layoutMode === 'HORIZONTAL' ? 'horizontal' : 'vertical',
        gap: Math.max(0, Number(node.itemSpacing) || 0),
        padding: layoutPadding(node),
        align: counterAlignment(node.counterAxisAlignItems),
        widthMode: node.layoutSizingHorizontal === 'HUG' ? 'hug' : 'fixed',
        heightMode: node.layoutSizingVertical === 'HUG' ? 'hug' : 'fixed',
        wrap: node.layoutWrap === 'WRAP',
        justify: primaryAlignment(node.primaryAxisAlignItems),
      };
      nodeOut.clipContent = !!node.clipsContent;
    }
    if (parentId && scene.nodes[parentId]?.layout?.mode !== 'none' && scene.nodes[parentId]?.layout) nodeOut.layoutItem = itemFor(node);
    add(nodeOut, parentId);
    if (Array.isArray(node.children)) for (const child of node.children) convert(child, nodeOut.id, Number(box.x) || 0, Number(box.y) || 0);
  };
  const topPages = pages.length ? pages : root.type === 'CANVAS' ? [root] : [{name: root.name, children: [root]}];
  for (const [index, page] of topPages.entries()) {
    const pageId = 'page_figma_' + index, children: string[] = [];
    scene.pages.push({id: pageId, name: String(page.name || 'Figma 页面').slice(0, 120), children});
    scene.nodes[pageId] = {id: pageId, type: 'frame', name: 'page', parentId: '', x: 0, y: 0, width: 0, height: 0, rotation: 0, opacity: 1, visible: true, locked: true, children, paint: {fill: '#00000000', stroke: '#00000000', strokeWidth: 0, radius: 0}};
    if (Array.isArray(page.children)) for (const child of page.children) convert(child, pageId, 0, 0);
    delete scene.nodes[pageId];
  }
  if (!Object.keys(scene.nodes).length) throw new Error('Figma JSON 没有可转换的图层');
  assertDocument(scene);
  return {scene, title: String(root.name || title).replace(/\.json$/i, '').slice(0, 120), assets: [], warnings: [...new Set(warnings)].slice(0, 80), source: 'Figma JSON'};
}
