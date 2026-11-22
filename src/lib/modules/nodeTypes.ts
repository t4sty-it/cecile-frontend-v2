import { Node as NodeType } from "@/lib/commands/node/node"
import { Imports, LoadedModule, registry } from "./registry"
import { WorkletModuleNode } from "./worklet"

// called when a worklet module's processor fails, see blame.ts
export type ModuleErrorHandler = (alias: string, module: LoadedModule, message: string) => void

// the node types the patch's worklet modules add, by alias; modules that
// aren't loaded or are blocked are left out (their nodes become placeholders)
export function moduleNodeTypes(imports: Imports, onError: ModuleErrorHandler): Record<string, NodeType> {
  return Object.fromEntries(Object.entries(imports).flatMap(([alias, ref]) => {
    const module = registry.get(ref)
    if (module == null || !('url' in module) || registry.isBlocked(ref)) return []
    const node: NodeType = {
      category: module.manifest.category,
      params: () => structuredClone(module.manifest.params),
      build: actx => new WorkletModuleNode(
        actx,
        { name: module.processor, url: module.url, manifest: module.manifest },
        message => onError(alias, module, message),
      ),
    }
    return [[alias, node]]
  }))
}
