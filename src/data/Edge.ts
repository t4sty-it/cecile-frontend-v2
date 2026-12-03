import { Param } from "./Param"

// What an edge knows of the params it connects: only what never changes
// once a param exists. Edges hold copies of their params, so anything else
// (the value, mostly) would go stale as soon as the param is edited: read
// it from the params instead.
export type ParamRef = Pick<Param, 'id' | 'parentId' | 'name' | 'type'>

export interface Edge {
  src: ParamRef
  dst: ParamRef
}
