/**
 * Collapse like VS Code, one level per click: the deepest open level closes first, then the
 * one above it, up to the top. Expand opens every level at once.
 */

type TreeNode = { key: string; children: TreeNode[] }

function levels(nodes: TreeNode[], depth = 0, out: { key: string; depth: number }[] = []): { key: string; depth: number }[] {
  for (const n of nodes) {
    out.push({ key: n.key, depth })
    levels(n.children, depth + 1, out)
  }
  return out
}

export function anyOpen(nodes: TreeNode[], isOpen: (key: string) => boolean): boolean {
  return levels(nodes).some((n) => isOpen(n.key))
}

/** Closes every open node at the deepest open level. Closed is written as false, so a default-open view closes too. */
export function collapseStep(open: Record<string, boolean>, nodes: TreeNode[], isOpen: (key: string) => boolean): Record<string, boolean> {
  const all = levels(nodes)
  const opened = all.filter((n) => isOpen(n.key))
  if (!opened.length) return open
  const deepest = Math.max(...opened.map((n) => n.depth))
  const next = { ...open }
  for (const n of opened) if (n.depth === deepest) next[n.key] = false
  return next
}

export function expandAll(nodes: TreeNode[]): Record<string, boolean> {
  return Object.fromEntries(levels(nodes).map((n) => [n.key, true]))
}
