import type {DesignDocument, DesignNode, Layout} from './types';

/** Keep capacity and spanning identical in the editor and the handoff inspector. */
export function layoutColumns(layout: Layout | undefined, width: number, items: readonly DesignNode[] = []) {
  if (!layout?.columns || !layout.wrap || layout.mode !== 'horizontal') return;
  const available = Math.max(0, width - layout.padding[1] - layout.padding[3]);
  const gap = layout.gap;
  let minimum = layout.minColumnWidth || 0, overflow = false;
  for (const child of items) {
    const item = child.layoutItem;
    if (!child.visible || item?.position === 'absolute') continue;
    // A fill child's current width is the result of the previous pass. Using
    // that width here would prevent a grid from ever growing its column count.
    const radians = child.rotation * Math.PI / 180;
    const required = item?.widthMode === 'fill' ? item.minWidth :
      Math.abs(Math.cos(radians)) * child.width + Math.abs(Math.sin(radians)) * child.height;
    if (required > available + 1e-5) overflow = true;
    const span = Math.min(item?.columnSpan ?? 1, layout.columns);
    minimum = Math.max(minimum, (required + gap) / span - gap);
  }
  // If even one track cannot contain the item, preserve its explicit minimum
  // and put it on a separate row. Never mutate requested columns or spans.
  const capacity = minimum + gap > 0 ? Math.floor((available + gap + 1e-5) / (minimum + gap)) : layout.columns;
  const count = overflow ? 1 : Math.max(1, Math.min(layout.columns, capacity));
  const track = Math.max(0, (available - gap * (count - 1)) / count);
  const span = (requested = 1) => Math.min(requested, count);
  const size = (requested?: number) => span(requested) * (track + gap) - gap;
  return {count, span, size, overflow};
}

export function frameColumns(doc: DesignDocument, frame?: DesignNode) {
  if (!frame?.layout?.columns) return;
  return layoutColumns(frame.layout, frame.width, frame.children.map(id => doc.nodes[id]));
}
