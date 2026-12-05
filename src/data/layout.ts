// The node layout, shared by the canvas (wire positions, see Graph), the
// language (where created nodes go) and the styles: AppGraph hands these to
// the stylesheets as CSS custom properties, so they're only set here.

export const NODE_WIDTH = 190
export const NODE_PADDING_TOP = 6
// the header and every param row are this tall
export const PARAM_ROW_HEIGHT = 22

// a node's height: its header plus one row per param
export const nodeHeight = (numParams: number) =>
  NODE_PADDING_TOP + PARAM_ROW_HEIGHT * (numParams + 1)

export const layoutCssVars = {
  '--node-width': `${NODE_WIDTH}px`,
  '--node-padding-top': `${NODE_PADDING_TOP}px`,
  '--param-row-height': `${PARAM_ROW_HEIGHT}px`,
} as React.CSSProperties
