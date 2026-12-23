import type {DesignDocument} from '@design/document';

/** Coarse capabilities used to skip commit passes that cannot change this scene. */
export interface SceneFeatures {
  variables: boolean;
  shapes: boolean;
  masks: boolean;
  images: boolean;
  components: boolean;
  constraints: boolean;
  layout: boolean;
  grids: boolean;
  connectors: boolean;
  paintStyles: boolean;
  prototype: boolean;
}

export function sceneFeatures(doc: DesignDocument): SceneFeatures {
  const features: SceneFeatures = {
    variables: !!doc.variables && Object.keys(doc.variables.items).length > 0,
    shapes: false,
    masks: false,
    images: false,
    components: false,
    constraints: false,
    layout: false,
    grids: false,
    connectors: false,
    paintStyles: Object.values(doc.styles).some(style=>style.kind==='effect'||style.kind==='stroke'),
    prototype: !!doc.prototype,
  };
  for (const node of Object.values(doc.nodes)) {
    if (node.connector) features.connectors = true;
    if (node.shape) features.shapes = true;
    if (node.mask) features.masks = true;
    if (node.type === 'image' || node.assetId) features.images = true;
    if (node.component || node.instance) features.components = true;
    if (node.constraints) features.constraints = true;
    if ((node.layout && node.layout.mode !== 'none') || node.type === 'group' || node.textAutoWidth || node.textAutoHeight) features.layout = true;
    if (node.gridStyleId || node.layoutGrids?.length) features.grids = true;
    if (node.interactions?.length || node.prototypeWidget) features.prototype = true;
    if (node.variableBindings || node.variableModes) features.variables = true;
    if (features.connectors && features.shapes && features.masks && features.images && features.components && features.constraints && features.layout && features.grids && features.prototype && features.variables) break;
  }
  if (!features.grids) for (const style of Object.values(doc.styles)) if (style.kind === 'grid') { features.grids = true; break; }
  return features;
}
