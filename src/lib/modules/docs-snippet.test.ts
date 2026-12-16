import { expect, test } from "bun:test"
import { execProgram } from "@/lib/lang"
import { graphOf, valuesOf } from "@/lib/graph"
import { Node } from "@/data/Node"
import { Param } from "@/data/Param"
import * as p from "@/data/Point"
import { parseAbstraction } from "./abstraction"

// the params that matter of the modules the example uses
const shapes: Record<string, [string, Param['type'], Param['dataType']][]> = {
  oscillator: [['frequency', 'input', 'number'], ['output', 'output', 'signal']],
  gain: [['input', 'input', 'signal'], ['gain', 'input', 'number'], ['output', 'output', 'signal']],
  filter: [['input', 'input', 'signal'], ['output', 'output', 'signal']],
  outlet: [['input', 'input', 'signal'], ['output', 'output', 'signal']],
  out: [['input', 'input', 'signal']],
}
const builders = Object.fromEntries(Object.entries(shapes).map(([name, params]) => [name, (): [Node, Param[]] => {
  const id = '' + Math.random()
  return [
    { id, name, position: p.of(0, 0) },
    params.map(([pname, type, dataType]) => ({ id: '' + Math.random(), parentId: id, name: pname, type, dataType })),
  ]
}]))

test('the abstraction example of docs/publishing.md runs as an imported group', () => {
  const body = parseAbstraction(`lfo := ( oscillator @frequency=0.2 > gain @gain=200 > outlet )
oscillator:vco > filter > outlet
lfo > frequency{ $oscillator:vco`)
  const { diff } = execProgram('voice > out', graphOf<Node, Param>([], [], []), builders, p.of(0, 0), {}, {
    definitions: { voice: { args: [], body } },
    buildGroup: () => ({ id: '' + Math.random(), name: 'group', group: true, position: p.of(0, 0) }),
  })
  const [nodes, params, edges] = valuesOf(diff)
  const vco = nodes.find(n => n.label == 'vco')!
  const vcoFrequency = params.find(q => q.parentId == vco.id && q.name == 'frequency')!

  expect(nodes.filter(n => n.name == 'voice')).toHaveLength(1)
  // the lfo group's pin modulates the vco's frequency
  expect(edges.some(e => e.dst == vcoFrequency.id)).toBe(true)
})
