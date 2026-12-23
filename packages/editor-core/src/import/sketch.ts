import {assertDocument,type DesignDocument,type DesignNode,type Effect,type Fill,type Layout} from '@design/document';
import {makeNode,newUUID} from '../designer-commands';
import type {ImportResult,ImportedAsset} from './types';

import {unzip} from './unzip';
const MAX_NODES = 10000;

type Json = Record<string, any>;
const pageRefs = (document: Json) => Array.isArray(document.pages) ? document.pages.map((ref: Json) => String(ref?._ref || '')).filter((ref: string) => ref.startsWith('pages/')) : [];

function color(value: Json | undefined, fallback = '#00000000') {
  if (!value) return fallback;
  const channel = (raw: unknown) => Math.round(Math.max(0, Math.min(1, Number(raw) || 0)) * 255);
  const alpha = value.alpha === undefined ? 1 : Math.max(0, Math.min(1, Number(value.alpha) || 0));
  return '#' + [value.red, value.green, value.blue].map(channel).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase() + Math.round(alpha * 255).toString(16).padStart(2, '0').toUpperCase();
}

function gradientPoint(value: unknown): [number, number] {
  const match = /\{\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\}/.exec(String(value || ''));
  return match ? [Number(match[1]) || 0, Number(match[2]) || 0] : [0.5, 0];
}
function gradientFill(item: Json, index: number): Fill | undefined {
  const gradient = item?.gradient;
  if (!gradient || item?.fillType !== 1) return;
  const stops = (Array.isArray(gradient.stops) ? gradient.stops : []).map((stop: Json) => ({offset: Math.max(0, Math.min(1, Number(stop.position) || 0)), color: color(stop.color)})).sort((a: {offset: number}, b: {offset: number}) => a.offset - b.offset);
  if (!stops.length) return;
  const from = gradientPoint(gradient.from), to = gradientPoint(gradient.to);
  const type = Number(gradient.gradientType) === 1 ? 'radial' : Number(gradient.gradientType) === 2 ? 'angular' : 'linear';
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
  return {type, stops, angle, center: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], radius: 0.5, visible: true};
}
function fillsOf(layer: Json): Fill[] {
  const result: Fill[] = [];
  for (const [index, item] of (Array.isArray(layer.style?.fills) ? layer.style.fills : []).entries()) {
    if (!item || item.isEnabled === false) continue;
    const gradient = gradientFill(item, index);
    if (gradient) { result.push(gradient); continue; }
    if (item.color) result.push({type: 'solid', color: color(item.color), visible: true});
  }
  return result;
}

function border(layer: Json) {
  const borders = Array.isArray(layer.style?.borders) ? layer.style.borders : [];
  const item = borders.find((value: Json) => value?.isEnabled !== false && value?.color);
  return item ? {color: color(item.color), width: Math.max(0, Number(item.thickness) || 0)} : undefined;
}

const POSTSCRIPT_FAMILIES: Record<string, string> = {
  PingFangSC: 'PingFang SC', TimesNewRomanPS: 'Times New Roman', ArialMT: 'Arial', Arial: 'Arial',
  HelveticaNeue: 'Helvetica Neue', SFProText: 'SF Pro Text', SFProDisplay: 'SF Pro Display',
  Roboto: 'Roboto', Inter: 'Inter', NotoSansCJKsc: 'Noto Sans CJK SC', MicrosoftYaHei: 'Microsoft YaHei',
  SourceHanSansCN: 'Source Han Sans CN', Georgia: 'Georgia', Menlo: 'Menlo',
};
function fontFamily(raw: string) {
  const name = raw.replace(/^["']|["']$/g, '').trim();
  if (POSTSCRIPT_FAMILIES[name]) return POSTSCRIPT_FAMILIES[name];
  const base = name.replace(/[-_].*$/, '').trim();
  return POSTSCRIPT_FAMILIES[base] || base || 'Arial';
}
function effectsOf(layer: Json, sx = 1, sy = 1): {effects: Effect[]; unsupported: number[]} {
  const effects: Effect[] = [], unsupported: number[] = [], scale = Math.min(sx, sy);
  const shadows = (items: Json[] | undefined, type: 'shadow' | 'innerShadow') => {
    for (const item of items || []) {
      if (!item || item.isEnabled === false || !item.color) continue;
      effects.push({type, x: (Number(item.offsetX) || 0) * scale, y: (Number(item.offsetY) || 0) * scale, blur: (Number(item.blurRadius) || 0) * scale, spread: (Number(item.spread) || 0) * scale, color: color(item.color), visible: true});
    }
  };
  shadows(layer.style?.shadows, 'shadow');
  shadows(layer.style?.innerShadows, 'innerShadow');
  const blur = layer.style?.blur;
  if (blur && blur.isEnabled !== false && Number(blur.radius) > 0) {
    const type = Number(blur.type) || 0, radius = Number(blur.radius) * scale;
    if (type === 0) effects.push({type: 'blur', blur: radius, visible: true});
    else if (type === 1) effects.push({type: 'motionBlur', blur: radius, angle: Number(blur.motionAngle) || 0, visible: true});
    else if (type === 3) effects.push({type: 'backgroundBlur', blur: radius, saturation: Number(blur.saturation) || 1, visible: true});
    else unsupported.push(type);
  }
  return {effects, unsupported};
}
function groupLayout(layer: Json): Layout | undefined {
  const group = layer.groupLayout;
  if (!group || !String(group._class || '').includes('Layout')) return;
  const axis = Number(group.axis);
  const anchor = Number(group.layoutAnchor);
  return {
    mode: axis === 1 ? 'vertical' : 'horizontal',
    gap: Math.max(0, Number(group.itemSpacing) || 0),
    padding: [0, 0, 0, 0],
    align: anchor === 1 ? 'center' : anchor === 2 ? 'end' : 'start',
    widthMode: 'fixed',
    heightMode: 'fixed',
  };
}
function textStyle(layer: Json) {
  const string = String(layer.attributedString?.string ?? '');
  const attribute = Array.isArray(layer.attributedString?.attributes) ? layer.attributedString.attributes[0]?.attributes : undefined;
  const font = attribute?.MSAttributedStringFontAttribute?.attributes;
  const name = String(font?.name || 'Arial'), weightMatch = /(bold|semibold|medium|light)/i.exec(name);
  const weight = weightMatch ? ({bold: 700, semibold: 600, medium: 500, light: 300} as Record<string, number>)[weightMatch[1].toLowerCase()] || 400 : 400;
  const size = Math.max(1, Number(font?.size) || 14), colour = attribute?.MSAttributedStringColorAttribute;
  const alignment = Number(attribute?.paragraphStyle?.alignment);
  return {
    content: string,
    fontFamily: fontFamily(name),
    fontSize: size,
    fontWeight: weight,
    lineHeight: Math.max(size, Number(attribute?.paragraphStyle?.maximumLineHeight) || size * 1.45),
    letterSpacing: Number(attribute?.kerning) || 0,
    align: (alignment === 1 ? 'right' : alignment === 2 ? 'center' : alignment === 3 ? 'justify' : 'left') as 'left' | 'center' | 'right' | 'justify',
    color: colour ? color(colour) : '#000000FF',
  };
}

export async function importSketch(bytes: Uint8Array, title = '导入 Sketch'): Promise<ImportResult> {
  const entries = await unzip(bytes);
  const documentRaw = entries.get('document.json');
  if (!documentRaw) throw new Error('Sketch 缺少 document.json');
  let document: Json;
  try { document = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(documentRaw)); } catch { throw new Error('Sketch document.json 格式错误'); }
  const refs = pageRefs(document);
  const pageEntry = (ref: string) => entries.get(ref) || entries.get(ref + '.json');
  if (!refs.length) for (const name of entries.keys()) if (/^pages\/[^/]+\.json$/.test(name)) refs.push(name.replace(/\.json$/, ''));
  if (!refs.length) throw new Error('Sketch 没有页面');
  const warnings: string[] = [], assets: ImportedAsset[] = [], usedAssets = new Map<string, string>();
  const masters = new Map<string, Json>();
  const collectMasters = (layers: Json[]) => {
    for (const layer of layers) {
      if (!layer || typeof layer !== 'object') continue;
      if (layer._class === 'symbolMaster' && layer.symbolID) masters.set(String(layer.symbolID), layer);
      if (Array.isArray(layer.layers)) collectMasters(layer.layers);
    }
  };
  const scene: DesignDocument = {schemaVersion: 3, pages: [], nodes: {}, styles: {}};
  let count = 0;
  const add = (node: DesignNode, parentId: string) => {
    if (++count > MAX_NODES) throw new Error('Sketch 图层超过 10000 个');
    scene.nodes[node.id] = node;
    if (scene.nodes[parentId]) scene.nodes[parentId].children.push(node.id);
  };
  const imageFor = (layer: Json) => {
    const ref = String(layer.image?._ref || '');
    if (!ref) return;
    const entry = entries.get(ref) || [...entries.entries()].find(([name]) => name.endsWith('/' + ref.split('/').pop()))?.[1];
    if (!entry) { warnings.push('缺少位图资源：' + ref); return; }
    if (usedAssets.has(ref)) return usedAssets.get(ref)!;
    const type = /\.png$/i.test(ref) ? 'image/png' : /\.jpe?g$/i.test(ref) ? 'image/jpeg' : 'image/webp';
    const id = newUUID();
    assets.push({id, type, bytes: entry});
    usedAssets.set(ref, id);
    return id;
  };
  for (const ref of refs) {
    const raw = pageEntry(ref);
    if (!raw) continue;
    try { const json = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(raw)); if (Array.isArray(json.layers)) collectMasters(json.layers); } catch {}
  }
  const convert = (layer: Json, parentId: string, sx = 1, sy = 1, originX = 0, originY = 0, depth = 0, overrides?: Map<string, string>) => {
    if (!layer || typeof layer !== 'object') return;
    const frame = layer.frame || {}, className = String(layer._class || ''), name = String(layer.name || className || '图层').slice(0, 120);
    if (layer.isVisible === false) return;
    const geometry = {x: ((Number(frame.x) || 0) - originX) * sx, y: ((Number(frame.y) || 0) - originY) * sy, width: Math.max(0, Number(frame.width) || 0) * sx, height: Math.max(0, Number(frame.height) || 0) * sy};
    if (className === 'symbolInstance') {
      const master = masters.get(String(layer.symbolID || ''));
      if (!master) { warnings.push('找不到符号主组件：' + name); return; }
      if (depth > 8) { warnings.push('符号嵌套过深：' + name); return; }
      const group = makeNode('group', parentId, geometry);
      group.name = name; group.rotation = Number(layer.rotation) || 0;
      const opacity = Number(layer.style?.contextSettings?.opacity);
      group.opacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
      group.locked = layer.isLocked === true; group.visible = layer.isVisible !== false;
      const instanceEffects = effectsOf(layer, sx, sy);
      if (instanceEffects.effects.length) group.paint.effects = instanceEffects.effects;
      if (layer.isFlippedHorizontal) group.flipX = true;
      if (layer.isFlippedVertical) group.flipY = true;
      add(group, parentId);
      const own = new Map<string, string>();
      for (const item of (Array.isArray(layer.overrideValues) ? layer.overrideValues : [])) {
        const match = /^(.+)_stringValue$/.exec(String(item?.overrideName || ''));
        if (match) own.set(match[1], String(item.value ?? ''));
        else if (item?.overrideName) warnings.push('符号覆盖未还原：' + name + ' / ' + item.overrideName);
      }
      const merged = new Map<string, string>([...(overrides || []), ...own]);
      const masterFrame = master.frame || {};
      const masterWidth = Math.max(1, Number(masterFrame.width) || geometry.width), masterHeight = Math.max(1, Number(masterFrame.height) || geometry.height);
      const msx = geometry.width / masterWidth || sx, msy = geometry.height / masterHeight || sy;
      for (const child of (Array.isArray(master.layers) ? master.layers : [])) convert(child, group.id, msx, msy, Number(masterFrame.x) || 0, Number(masterFrame.y) || 0, depth + 1, merged);
      return;
    }
    const enabledFills = (Array.isArray(layer.style?.fills) ? layer.style.fills : []).filter((fill: Json) => fill?.isEnabled !== false);
    if (enabledFills.some((fill: Json) => fill?.fillType !== undefined && fill.fillType !== 0 && fill.fillType !== 1)) warnings.push('图案/噪点填充未导入：' + name);
    if ((layer.style?.borders || []).filter((value: Json) => value?.isEnabled !== false).length > 1) warnings.push('多描边仅导入第一条：' + name);
    if (layer.hasClippingMask) warnings.push('剪切蒙版未导入：' + name);
    let node: DesignNode | undefined;
    if (className === 'artboard') node = makeNode('frame', parentId, geometry);
    else if (className === 'group' || className === 'symbolMaster') { node = makeNode('group', parentId, geometry); if (className === 'symbolMaster') warnings.push('主组件按组导入：' + name); }
    else if (className === 'rectangle' || className === 'shapeGroup') node = makeNode(className === 'shapeGroup' ? 'group' : 'rect', parentId, geometry);
    else if (className === 'oval') node = makeNode('ellipse', parentId, geometry);
    else if (className === 'text') node = makeNode('text', parentId, geometry);
    else if (className === 'bitmap') node = makeNode('image', parentId, geometry);
    else if (className === 'shapePath') {
      if (!Array.isArray(layer.points) || !layer.points.length) { warnings.push('空矢量路径：' + name); return; }
      node = makeNode('path', parentId, geometry);
    }
    else if (Array.isArray(layer.layers)) node = makeNode('group', parentId, geometry);
    else { warnings.push('未支持的图层类型：' + className + ' / ' + name); return; }
    node.name = name;
    node.rotation = Number(layer.rotation) || 0;
    const opacity = Number(layer.style?.contextSettings?.opacity);
    node.opacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
    node.locked = layer.isLocked === true;
    node.visible = layer.isVisible !== false;
    if (layer.isFlippedHorizontal) node.flipX = true;
    if (layer.isFlippedVertical) node.flipY = true;
    if (className === 'artboard') {
      const layout = groupLayout(layer);
      if (layout) node.layout = layout;
    }
    const effectResult = effectsOf(layer, sx, sy);
    if (effectResult.effects.length) node.paint.effects = effectResult.effects;
    if (effectResult.unsupported.length) warnings.push('不支持的模糊类型 ' + effectResult.unsupported.join(',') + '：' + name);
    if (className === 'text') {
      if (Array.isArray(layer.attributedString?.attributes) && layer.attributedString.attributes.length > 1) warnings.push('多段文字样式仅保留首段：' + name);
      const text = textStyle(layer);
      const override = overrides?.get(String(layer.do_objectID || ''));
      if (override !== undefined) text.content = override;
      const scale = Math.min(sx, sy);
      text.fontSize = Math.max(1, text.fontSize * scale);
      text.lineHeight = Math.max(text.fontSize, text.lineHeight * scale);
      text.letterSpacing *= sx;
      node.text = text;
      node.textAutoHeight = false;
      node.textAutoWidth = false;
      node.paint.fill = '#00000000';
    } else {
      const fills = fillsOf(layer);
      if (fills.length) {
        node.paint.fills = fills;
        const firstSolid = fills.find(fill => fill.type === 'solid');
        node.paint.fill = firstSolid?.type === 'solid' ? firstSolid.color : '#00000000';
      }
      const line = border(layer);
      if (line) { node.paint.stroke = line.color; node.paint.strokeWidth = line.width * Math.min(sx, sy); }
      if (className === 'rectangle') node.paint.radius = Math.max(0, Number(layer.fixedRadius) || 0) * Math.min(sx, sy);
      if (className === 'artboard') {
        node.clipContent = true;
        if (layer.hasBackgroundColor && layer.backgroundColor) node.paint.fill = color(layer.backgroundColor);
        else node.paint.fill = '#00000000';
      }
      if (className === 'bitmap') {
        const assetId = imageFor(layer);
        if (!assetId) return;
        node.assetId = assetId;
        node.imageFit = 'cover';
      }
    }
    if (className === 'shapePath') {
      const parse = (value: unknown): [number, number] => {
        const match = /\{\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\}/.exec(String(value || ''));
        return match ? [Number(match[1]) || 0, Number(match[2]) || 0] : [0, 0];
      };
      const anchors = (layer.points as Json[]).filter(point => point && point.point).map(point => {
        const [px, py] = parse(point.point), [ix, iy] = point.hasCurveTo ? parse(point.curveTo) : [px, py], [ox, oy] = point.hasCurveFrom ? parse(point.curveFrom) : [px, py];
        return {x: px * geometry.width, y: py * geometry.height, inX: (ix - px) * geometry.width, inY: (iy - py) * geometry.height, outX: (ox - px) * geometry.width, outY: (oy - py) * geometry.height};
      });
      node.path = {fillRule: Number(layer.style?.windingRule) === 1 ? 'evenodd' : 'nonzero', contours: [{closed: layer.isClosed === true, anchors}]};
    }
    add(node, parentId);
    if (Array.isArray(layer.layers)) for (const child of layer.layers) convert(child, node.id, sx, sy, 0, 0, depth, overrides);
  };
  for (const [index, ref] of refs.entries()) {
    const raw = pageEntry(ref);
    if (!raw) { warnings.push('缺少页面：' + ref); continue; }
    let pageJson: Json;
    try { pageJson = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(raw)); } catch { warnings.push('页面格式错误：' + ref); continue; }
    const pageId = 'page_sketch_' + index, children: string[] = [];
    scene.pages.push({id: pageId, name: String(pageJson.name || 'Sketch 页面').slice(0, 120), children});
    if (!Array.isArray(pageJson.layers)) continue;
    // Page-level pseudo nodes need a temporary page object in the scene; its
    // children array is shared with the page so deleting the object preserves roots.
    scene.nodes[pageId] = {id: pageId, type: 'frame', name: 'page', parentId: '', x: 0, y: 0, width: 0, height: 0, rotation: 0, opacity: 1, visible: true, locked: true, children, paint: {fill: '#00000000', stroke: '#00000000', strokeWidth: 0, radius: 0}};
    for (const layer of pageJson.layers) convert(layer, pageId);
    delete scene.nodes[pageId];
  }
  if (!Object.keys(scene.nodes).length) throw new Error('Sketch 没有可转换的图层');
  assertDocument(scene);
  return {scene, title: title.replace(/\.sketch$/i, '').slice(0, 120), assets, warnings, source: 'Sketch'};
}
