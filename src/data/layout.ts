// The node layout, shared by the canvas (wire positions, see Graph), the
// language (where created nodes go) and the styles: AppGraph hands these to
// the stylesheets as CSS custom properties, so they're only set here.

export const NODE_WIDTH = 190
export const NODE_PADDING_TOP = 6
export const NODE_PADDING_BOTTOM = 3
// the header and every param row are this tall
export const PARAM_ROW_HEIGHT = 22

// a node's height: its paddings, its header and one row per param
export const nodeHeight = (numParams: number) =>
  NODE_PADDING_TOP + PARAM_ROW_HEIGHT * (numParams + 1) + NODE_PADDING_BOTTOM

// the default inlet and outlet are drawn on the header row, taking no row of their own
export const isHeaderParam = (param: { name: string, type: string }) =>
  (param.type === 'input' && param.name === 'input') ||
  (param.type === 'output' && param.name === 'output')

// how many rows a node's params take below the header: one per param, except
// the first default inlet and outlet (see data/Graph.ts)
export const paramRowCount = (params: { name: string, type: string }[]) =>
  params.length -
  (params.some(p => isHeaderParam(p) && p.type === 'input') ? 1 : 0) -
  (params.some(p => isHeaderParam(p) && p.type === 'output') ? 1 : 0)

export const layoutCssVars = {
  '--node-width': `${NODE_WIDTH}px`,
  '--node-padding-top': `${NODE_PADDING_TOP}px`,
  '--node-padding-bottom': `${NODE_PADDING_BOTTOM}px`,
  '--param-row-height': `${PARAM_ROW_HEIGHT}px`,
} as React.CSSProperties
