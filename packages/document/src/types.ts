import type {BlendMode} from './blend';
export interface ParametricShape {kind:'polygon'|'star';count:number;innerRatio:number;cornerRadius:number}
export interface EllipseArc {start:number;sweep:number;innerRatio:number;mode:'sector'|'arc'}
export type NodeType = 'frame' | 'group' | 'rect' | 'ellipse' | 'line' | 'text' | 'image' | 'path';
export interface GradientStop { offset:number; color:string }
export type Fill = {type:'solid';color:string;visible:boolean} | {type:'linear'|'radial'|'angular';stops:GradientStop[];angle:number;center:[number,number];radius:number;visible:boolean};
export type StrokeCap = 'butt'|'round'|'square';
export type StrokeJoin = 'miter'|'round'|'bevel';
export type StrokeArrow = 'none'|'open'|'triangle'|'circle'|'square'|'diamond';
export interface Stroke {color:string;width:number;visible:boolean;sides?:[number,number,number,number];align?:'inside'|'center'|'outside';dash?:number[];dashOffset?:number;cap?:StrokeCap;join?:StrokeJoin;miterLimit?:number;startArrow?:StrokeArrow;endArrow?:StrokeArrow}
export type Effect = {type:'shadow'|'innerShadow';x:number;y:number;blur:number;spread?:number;color:string;visible:boolean} | {type:'blur'|'backgroundBlur';blur:number;saturation?:number;visible:boolean} | {type:'motionBlur';blur:number;angle:number;visible:boolean} | GlassEffect;
export interface GlassEffect {type:'glass';blur:number;saturation:number;refraction:number;depth:number;dispersion:number;lightAngle:number;lightIntensity:number;visible:boolean}
export interface Paint { fill: string; stroke: string; strokeWidth: number; radius: number; cornerRadii?:[number,number,number,number]; fills?:Fill[];strokes?:Stroke[];effects?:Effect[] }
export interface TextLayoutOptions {
  verticalAlign?:'top'|'middle'|'bottom';
  textCase?:'original'|'upper'|'lower'|'title';
  textWidth?:'normal'|'full'|'half';
  kerning?:'auto'|'normal'|'none';
  ligatures?:'auto'|'none';
}
export interface TextStyle extends TextLayoutOptions { fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number; align: 'left' | 'center' | 'right' | 'justify'; paragraphSpacing?:number; color: string;italic?:boolean;decoration?:'none'|'underline'|'line-through' }
export interface TextRun {start:number;end:number;style:Partial<Omit<TextStyle,'align'|'paragraphSpacing'|keyof TextLayoutOptions>>&{href?:string}}
export interface Layout { mode: 'none' | 'horizontal' | 'vertical'; gap: number; padding: [number, number, number, number]; align: 'start' | 'center' | 'end' | 'stretch'; widthMode: 'fixed' | 'hug'; heightMode: 'fixed' | 'hug';wrap?:boolean;lineGap?:number;justify?:'start'|'center'|'end'|'space-between'
  columns?:number; minColumnWidth?:number; alignContent?:'start'|'center'|'end'|'space-between'|'space-around'|'space-evenly'
}
export interface LayoutItem {position?:'flow'|'absolute';widthMode:'fixed'|'fill';heightMode:'fixed'|'fill';minWidth:number;maxWidth:number;minHeight:number;maxHeight:number;grow:number;columnSpan?:number;alignSelf?:Layout['align']}
export interface Constraints {horizontal:'start'|'end'|'center'|'stretch'|'scale';vertical:'start'|'end'|'center'|'stretch'|'scale'}
export type VariableField='fill'|'stroke'|'radius'|'opacity'|'width'|'height'|'fontSize'|'textColor'|'textContent'|'gap'|'visible'|'fontFamily'|'lineHeight'|'letterSpacing'|'paragraphSpacing'|'strokeWidth'|'paddingTop'|'paddingRight'|'paddingBottom'|'paddingLeft'|'lineGap';
export type VariableLiteral=string|number|boolean;
export type VariableValue=VariableLiteral|{alias:string};
export interface LibraryReference {fileId:string;sourceId:string;version:number}
export interface ResourceMetadata {published?:boolean;library?:LibraryReference;description?:string}
export interface VariableCollection {name:string;modes:string[];mode:string;library?:LibraryReference}
export interface DesignVariable extends ResourceMetadata {name:string;type:'color'|'number'|'string'|'boolean';values:Record<string,VariableValue>;collectionId?:string;description?:string;codeName?:string}
export interface Variables {modes:string[];mode:string;items:Record<string,DesignVariable>;collections?:Record<string,VariableCollection>}
export type BooleanOperation='unite'|'subtract'|'intersect'|'exclude';
export type BooleanOperand=Pick<DesignNode,'id'|'name'|'x'|'y'|'width'|'height'|'rotation'|'flipX'|'flipY'|'paint'|'path'|'boolean'|'ellipseArc'> & {type:'rect'|'ellipse'|'path'};
export interface EditableBoolean {operation:BooleanOperation;operands:BooleanOperand[]}
export type PrototypeTrigger='click'|'hover'|'mouseLeave'|'dragLeft'|'dragRight'|'dragUp'|'dragDown'|'afterDelay'|'change'|'submit';
export interface PrototypeWidget {kind:'input'|'textarea'|'checkbox'|'switch'|'radio'|'select'|'slider'|'button'|'form'|'panel'|'table'|'chart'|'tree';label:string;value:VariableLiteral;fontSize:number;textColor:string;accent:string;variableId?:string;placeholder?:string;inputType?:'text'|'email'|'password';required?:boolean;disabled?:boolean;min?:number;max?:number;step?:number;minLength?:number;maxLength?:number;options?:{value:string;label:string;parent?:string}[];columns?:string[];rows?:string[][];values?:number[];chart?:'bar'|'line'|'pie';pageSize?:number;buttonAction?:'none'|'submit'|'reset'}
export interface PrototypeValue {variableId:string;value:VariableLiteral}
export interface PrototypeCondition extends PrototypeValue {operator:'eq'|'neq'|'gt'|'gte'|'lt'|'lte'}
export interface PrototypeInteraction {trigger:PrototypeTrigger;delay:number;action:'navigate'|'back'|'overlay'|'closeOverlay'|'setVariable'|'scrollTo'|'openUrl';targetId?:string;url?:string;scrollMargin?:number;transition:'instant'|'fade'|'slide'|'smart'|'zoom'|'push';duration:number;
  direction?:'left'|'right'|'up'|'down'; easing?:'linear'|'ease-in'|'ease-out'|'ease-in-out'|'spring'|'custom';
  bezier?:[number,number,number,number]; motionDelay?:number;
  condition?:PrototypeCondition;assignment?:PrototypeValue;elseTargetId?:string}
export type RasterFormat='PNG'|'JPG'|'WEBP';
export type ExportFormat=RasterFormat|'SVG'|'PDF';
export interface ExportSetting {scale:number;suffix:string;format:ExportFormat}
/** Source-image coordinates, normalized to 0..1. The original asset is retained. */
export interface ImageCrop {x:number;y:number;width:number;height:number}
export interface LayerMask {type:'vector'|'alpha';sourceId:string}
export type DevelopmentStatus='ready'|'in_progress'|'done';
export interface DevelopmentUpdate {status?:DevelopmentStatus|null;assigneeId?:string|null;dueDate?:string|null;confirm?:boolean}
export interface DesignSlice {id:string;name:string;pageId:string;x:number;y:number;width:number;height:number;exportSettings:ExportSetting[]}
/** Positions are measured in the owning page or frame's local coordinates. */
export interface ReferenceGuide { id:string; axis:'x'|'y'; position:number }
export interface LayoutGrid {
  id:string; type:'grid'|'columns'|'rows'; visible:boolean; color:string;
  size:number; count:number; gutter:number; margin:number;
  alignment:'stretch'|'start'|'center'|'end';
}
export type ConnectorSide='auto'|'left'|'right'|'top'|'bottom';
export interface ConnectorPort {nodeId:string;side:ConnectorSide}
export interface Connector {routing:'straight'|'elbow';start?:ConnectorPort;end?:ConnectorPort}
export interface DesignNode {
  connector?:Connector;
  guides?:ReferenceGuide[];
  layoutGrids?:LayoutGrid[];
  gridStyleId?:string;
  effectStyleId?:string;
  strokeStyleId?:string;
  developmentStatus?:DevelopmentStatus;
  developmentAssignee?:string;
  developmentDueDate?:string;
  developmentRevision?:string;
  exportAlias?:string;
  exportSettings?:ExportSetting[];
  id: string; type: NodeType; name: string; parentId: string;
  x: number; y: number; width: number; height: number; rotation: number;
  shape?:ParametricShape;
  ellipseArc?:EllipseArc;
  blendMode?:BlendMode;
  constrainProportions?:boolean;
  flipX?:boolean;flipY?:boolean;
  opacity: number; visible: boolean; locked: boolean; children: string[]; paint: Paint;
  text?: TextStyle & { content: string; runs?:TextRun[] }; textAutoHeight?: boolean; textAutoWidth?: boolean;
  /** Optional for compatibility. Legacy documents retain explicit names and line heights. */
  /** Markers are rendered per paragraph. Lists and fixed-box truncation never rewrite source text. */
  textList?: 'bullet'|'ordered'; textEllipsis?: boolean;
  textAutoName?: boolean; textAutoLineHeight?: boolean; layout?: Layout; clipContent?: boolean;layoutItem?:LayoutItem;constraints?:Constraints;
  path?: VectorPath; component?: true; instance?: ComponentInstance; componentVariant?:{setId:string;values:Record<string,string>};
  /** Host-assigned plugin namespace -> layer-local string data. */
  pluginData?:Record<string,Record<string,string>>;
  componentInfo?:{description?:string;url?:string};
  componentProperties?:ComponentProperty[];
  exposedInstances?:string[];
  assetId?: string; imageFit?: 'contain' | 'cover' | 'stretch' | 'tile';
  imageTile?:[number,number];
  imageAdjustments?:{brightness:number;contrast:number;saturation:number};
  colorStyleId?: string; textStyleId?: string;
  imageCrop?:ImageCrop;
  mask?:LayerMask;
  variableBindings?:Partial<Record<VariableField,string>>;
  variableModes?:Record<string,string>;
  boolean?:EditableBoolean;
  interactions?:PrototypeInteraction[];
  prototypeWidget?:PrototypeWidget;
  prototypePosition?:{mode:'scroll'|'fixed'|'sticky';top?:number;left?:number}; prototypeScroll?:'vertical'|'horizontal'|'both';
  library?:{fileId:string;sourceId:string;version:number;mapping:Record<string,string>};
}
export interface GridStyle extends ResourceMetadata {name:string;kind:'grid';value:LayoutGrid[];published?:boolean;library?:{fileId:string;sourceId:string;version:number}}
export type DesignStyle = ResourceMetadata & ({ name: string; kind: 'color'; value: string } | { name: string; kind: 'text'; value: TextStyle } | {name:string;kind:'effect';value:Effect[]} | {name:string;kind:'stroke';value:Stroke[]} | GridStyle);
export interface DesignDocument {
  schemaVersion: 1 | 2 | 3;
  pages: { id: string; name: string; children: string[]; guides?:ReferenceGuide[] }[];
  nodes: Record<string, DesignNode>;
  styles: Record<string, DesignStyle>;
  slices?:Record<string,DesignSlice>;
  variables?:Variables;
  prototype?:{startFrameId:string};
}

export interface PathAnchor { x:number; y:number; inX:number; inY:number; outX:number; outY:number; vertexId?:string; edgeId?:string }
/** An edge reference follows its stored direction unless reversed. Inner loops are holes. */
export interface VectorEdgeRef {edgeId:string; reversed:boolean}
export interface VectorRegion {id:string; loops:VectorEdgeRef[][]; fills:Fill[]}
export interface VectorPath { fillRule: 'nonzero' | 'evenodd'; contours: {closed:boolean; anchors:PathAnchor[]}[]; regions?:VectorRegion[] }
export type OverrideField = 'connector' | 'ellipseArc' | 'shape' | 'blendMode' | 'text' | 'paint' | 'visible' | 'x' | 'y' | 'width' | 'height' | 'rotation' | 'opacity' | 'path' | 'layout' | 'layoutItem' | 'constraints' | 'textAutoHeight'|'textAutoWidth'|'textAutoName'|'textAutoLineHeight'|'textList'|'textEllipsis' | 'clipContent' | 'imageFit' | 'imageCrop' | 'imageTile' | 'imageAdjustments' | 'mask' | 'variableBindings' | 'variableModes' | 'boolean' | 'interactions' | 'prototypeScroll' | 'prototypePosition' | 'exportAlias' | 'exportSettings' | 'constrainProportions' | 'flipX' | 'flipY' | 'guides' | 'layoutGrids' | 'gridStyleId' | 'effectStyleId' | 'strokeStyleId' | 'colorStyleId' | 'textStyleId' | 'prototypeWidget';
export interface ComponentProperty {id:string;name:string;type:'text'|'boolean'|'instance';targetId:string;preferredValues?:string[]}
export type TextOverrideKey = keyof NonNullable<DesignNode['text']>;
export interface ComponentSwap {
  /** Keys explicitly edited inside an existing "text" override, by source layer. */
  textFields?:Record<string,TextOverrideKey[]>;
  swaps?:Record<string,ComponentSwap>;componentId:string;mapping:Record<string,string>;overrides:Record<string,OverrideField[]>}
export interface ComponentInstance extends ComponentSwap {swaps?:Record<string,ComponentSwap>}
