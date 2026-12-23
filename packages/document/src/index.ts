export * from './ellipse-arc';
import {shapeIssues} from './parametric-shapes';
export * from './parametric-shapes';
export * from './blend';
import {widgetIssues} from './prototype-widgets';
export * from './prototype-widgets';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import schema from '../../../contracts/document.schema.json';
import sample from '../../../contracts/sample.document.json';
import type { DesignDocument, DesignNode } from './types';
import { componentIssues } from './components';
import {validTextBoundary} from './appearance';
import {variableIssues} from './variables';
import {booleanIssues} from './editable-boolean';
import {prototypeIssues} from './prototype';
import {maskAndCropIssues} from './image-crop';
import {vectorNetworkIssues} from './vector-network';
export * from './vector-network';
import {vectorRegionIssues} from './vector-regions';
export * from './vector-regions';
import {effectiveGrids} from './grid-styles';
export * from './grid-styles';
import {acceptsPaintStyle,materializePaintStyle} from './paint-styles';
export * from './paint-styles';
import {connectorIssues,validTextLink} from './links';
export * from './links';
export type * from './types';
export * from './vector';
export * from './patch';
export * from './appearance';
export * from './stroke-geometry';
export * from './image-crop';
export {componentOrder,componentTree,componentSegments,componentReferences,referenceAt,allowsComponentSlot,nestedReference,exposedPropertyGroups} from './components';
export * from './variables';
export * from './editable-boolean';
export * from './text-merge';
export * from './prototype';

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const schemaCheck = ajv.compile<DesignDocument>(schema);
export class SceneValidationError extends Error {
  constructor(public readonly issues: string[]) { super(issues.join('; ')); this.name = 'SceneValidationError'; }
}
export function assertDocument(value: unknown): asserts value is DesignDocument {
  if (!schemaCheck(value)) throw new SceneValidationError(ajv.errorsText(schemaCheck.errors).split(', '));
  const doc = value as DesignDocument;
  const issues: string[] = [], seen = new Set<string>(), active = new Set<string>();
  const ids = new Set<string>();
  for(const [id,style] of Object.entries(doc.styles))if(style.kind==='grid'&&new Set(style.value.map(g=>g.id)).size!==style.value.length)issues.push('Duplicate grid style entry: '+id);
  for(const owner of [...doc.pages,...Object.values(doc.nodes)])for(const field of ['guides','layoutGrids'] as const){const items=(owner as DesignNode)[field]||[];if(new Set(items.map(g=>g.id)).size!==items.length)issues.push('Duplicate '+field+' ID: '+owner.id);}
  for (const page of doc.pages) { if (ids.has(page.id)) issues.push('Duplicate page ID: ' + page.id); ids.add(page.id); }
  for (const [key, node] of Object.entries(doc.nodes)) {
    if (key !== node.id || ids.has(key)) issues.push('Invalid node ID: ' + key);
    ids.add(key);issues.push(...shapeIssues(node),...connectorIssues(doc,node));
    if(node.text?.runs?.some(r=>r.style.href!==undefined&&!validTextLink(r.style.href)))issues.push('Invalid text URL: '+key);
    if (node.type === 'line' && node.height !== 0) issues.push('Line height must be zero: ' + key);
    if (node.colorStyleId && doc.styles[node.colorStyleId]?.kind !== 'color') issues.push('Invalid color style: ' + key);
    if (node.textStyleId && (node.type !== 'text' || doc.styles[node.textStyleId]?.kind !== 'text')) issues.push('Invalid text style: ' + key);
    if(node.effectStyleId&&(doc.styles[node.effectStyleId]?.kind!=='effect'||!acceptsPaintStyle(node,doc.styles[node.effectStyleId])))issues.push('Invalid effect style: '+key);
    if(node.strokeStyleId&&(doc.styles[node.strokeStyleId]?.kind!=='stroke'||!acceptsPaintStyle(node,doc.styles[node.strokeStyleId])))issues.push('Invalid stroke style: '+key);
    if(node.gridStyleId&&(node.type!=='frame'||doc.styles[node.gridStyleId]?.kind!=='grid'))issues.push('Invalid grid style: '+key);
    for(const fill of [...(node.paint.fills||[]),...(node.path?.regions||[]).flatMap(r=>r.fills)])if(fill.type!=='solid'&&fill.stops.some((stop,i)=>i>0&&stop.offset<fill.stops[i-1].offset))issues.push('Gradient stops must be ordered: '+key);
    if(node.layoutItem&&(node.layoutItem.minWidth>node.layoutItem.maxWidth||node.layoutItem.minHeight>node.layoutItem.maxHeight))issues.push('Invalid layout size limits: '+key);
    let end=0;for(const run of node.text?.runs||[]){if(!validTextBoundary(node.text!.content,run.start)||!validTextBoundary(node.text!.content,run.end)||run.end<=run.start||run.start<end)issues.push('Invalid text range: '+key);end=run.end;}
  }
  for(const [key,slice] of Object.entries(doc.slices||{})){
    if(key!==slice.id||ids.has(key)||!doc.pages.some(p=>p.id===slice.pageId))issues.push('Invalid slice: '+key);
    ids.add(key);
  }
  function visit(id: string, parentId: string, depth: number) {
    const node = doc.nodes[id];
    if (!node) { issues.push('Missing node: ' + id); return; }
    if (active.has(id) || seen.has(id)) { issues.push('Cycle or duplicate mount: ' + id); return; }
    if (depth > 32) { issues.push('Depth exceeds 32'); return; }
    if (node.parentId !== parentId) issues.push('Parent mismatch: ' + id);
    active.add(id); seen.add(id);
    node.children.forEach(child => visit(child, id, depth + 1));
    active.delete(id);
  }
  doc.pages.forEach(page => page.children.forEach(id => visit(id, page.id, 1)));
  if (seen.size !== Object.keys(doc.nodes).length) issues.push('Unreachable nodes');
  let anchors=0;
  for(const n of Object.values(doc.nodes))if(n.path){issues.push(...vectorNetworkIssues(n.path),...vectorRegionIssues(n.path));const count=n.path.contours.reduce((sum,c)=>sum+c.anchors.length,0);if(count>4096)issues.push('Path exceeds 4096 anchors');anchors+=count;}
  if(anchors>20000)issues.push('Document exceeds 20000 anchors');
  if(!issues.length)issues.push(...componentIssues(doc));
  issues.push(...widgetIssues(doc),...variableIssues(doc),...booleanIssues(doc),...prototypeIssues(doc),...maskAndCropIssues(doc));
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 5 * 1024 * 1024) issues.push('Scene exceeds 5 MiB');
  if (issues.length) throw new SceneValidationError(issues);
}
export function createSampleDocument(): DesignDocument { const doc = structuredClone(sample); assertDocument(doc); return doc; }
export function resolveNode(doc: DesignDocument, id: string): DesignNode {
  const node = structuredClone(doc.nodes[id]);
  if (!node) throw new Error('Unknown node: ' + id);
  if(node.effectStyleId)materializePaintStyle(doc,node,'effect');
  if(node.strokeStyleId)materializePaintStyle(doc,node,'stroke');
  if(node.gridStyleId)node.layoutGrids=structuredClone(effectiveGrids(doc,node));
  const textStyle = node.textStyleId && doc.styles[node.textStyleId];
  if (node.text && textStyle && textStyle.kind === 'text') Object.assign(node.text, textStyle.value);
  const color = node.colorStyleId && doc.styles[node.colorStyleId];
  if (color && color.kind === 'color') {
    if (node.text) node.text.color = color.value; else {node.paint.fill = color.value;if(node.paint.fills?.length)node.paint.fills[0]={type:'solid',color:color.value,visible:true};}
  }
  return node;
}
export function migrateDocument(value: unknown): DesignDocument {
  assertDocument(value); const doc=structuredClone(value);doc.schemaVersion=3;return doc;
}

export * from './prototype-motion';
export * from './motion-timing';
export * from './layout-columns';
export * from './effects';
export * from './text-display';
export * from './font-family';
export * from './widget-visuals';
