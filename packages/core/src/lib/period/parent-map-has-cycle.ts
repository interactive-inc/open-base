/** 子から親への対応をたどり、どこかで同じ節点に戻るか判定する。 */
export function parentMapHasCycle<TNode>(parents: ReadonlyMap<TNode, TNode>): boolean {
  const acyclic = new Set<TNode>()
  for (const start of parents.keys()) {
    const path = new Set<TNode>()
    let current: TNode | undefined = start
    while (current !== undefined && !acyclic.has(current)) {
      if (path.has(current)) return true
      path.add(current)
      current = parents.get(current)
    }
    for (const node of path) acyclic.add(node)
  }
  return false
}
