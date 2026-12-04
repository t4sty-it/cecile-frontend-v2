import { Point } from "@/data/Point"

// The canvas scrolls, so a point on screen sits at a different spot of it
// depending on the scroll: measure from the canvas element's own corner,
// which moves with the scroll.
export function canvasPoint(canvas: HTMLElement | null, client: Point): Point {
  const rect = canvas?.getBoundingClientRect()
  return {x: client.x - (rect?.left ?? 0), y: client.y - (rect?.top ?? 0)}
}
