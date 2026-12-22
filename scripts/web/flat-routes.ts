import { globSync } from "node:fs"

export function routeFiles(root: string) {
  return [...globSync("**/*.{ts,tsx}", { cwd: root })]
    .filter((file) => /^[^/]+(?:\/route)?\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .sort()
}

/** URLに表れない親と任意セグメントを解決してから、HTTPルーターへ登録する。 */
export function routeUrls(file: string): string[] {
  const name = file.replace(/(?:\/route)?\.tsx?$/, "")
  if (/["\\\n\r]/.test(name)) {
    throw new Error("Invalid route: " + file)
  }
  const parts = name.match(/(?:\[[^\]]*\]|[^.[])+/g) ?? []
  let paths = [""]
  for (const [i, raw] of parts.entries()) {
    const optional = raw.startsWith("(") && raw.endsWith(")")
    let part = optional ? raw.slice(1, -1) : raw
    if (part.startsWith("_")) {
      continue
    }
    if (part.endsWith("_")) {
      part = part.slice(0, -1)
    }
    if (part === "$" && i !== parts.length - 1) {
      throw new Error("Splat must be last: " + file)
    }
    const value = part === "$" ? ":*{.*}" : part.replace(/^\$/, ":").replace(/\[([^\]]*)\]/g, "$1")
    if (value === ":id") {
      throw new Error("Use a resource name for the parameter: " + file)
    }
    paths = paths.flatMap((path) => [
      path + "/" + value,
      ...(optional || part === "$" ? [path] : []),
    ])
  }
  const byShape = new Map<string, string>()
  for (const path of paths) {
    const shape = path.replace(/:[^/]+/g, ":")
    if (!byShape.has(shape)) {
      byShape.set(shape, path || "/")
    }
  }
  return [...byShape.values()]
}
