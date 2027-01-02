import { globSync, readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import { expect, test } from "vitest"
import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { PERMISSION_CATALOG } from "@/api/http/permissions/permission.catalog"

const root = resolve(import.meta.dirname, "../../.docs")
const features = globSync("features/*/*.md", { cwd: root }).sort()
const laws = globSync("references/laws/*.md", { cwd: root }).filter(
  (path) => basename(path) !== "index.md",
)

/** 機能と法令の文書は、一行の値か一段の箇条書きで項目を記述する。 */
function metadata(path: string) {
  const body = readFileSync(resolve(root, path), "utf8").replaceAll("\r\n", "\n")
  const block = body.match(/^---\n([\s\S]*?)\n---\n/)?.[1]
  if (!block) {
    throw new Error(path)
  }
  return {
    value(key: string) {
      const line = block.split("\n").find((entry) => entry.startsWith(key + ": "))
      if (!line) {
        throw new Error(path + " " + key)
      }
      return line.slice(key.length + 2)
    },
    list(key: string) {
      const lines = block.split("\n")
      if (lines.includes(key + ": []")) {
        return []
      }
      const start = lines.indexOf(key + ":")
      if (start === -1) {
        throw new Error(path + " " + key)
      }
      const entries: string[] = []
      for (const line of lines.slice(start + 1)) {
        if (!line.startsWith("  - ")) {
          break
        }
        entries.push(line.slice(4))
      }
      expect(entries.length, path + " " + key).toBeGreaterThan(0)
      expect(new Set(entries).size, path + " " + key).toBe(entries.length)
      return entries
    },
  }
}

test("機能の識別子と名前、実装状況、危険度が一覧と一致する", () => {
  const index = readFileSync(resolve(root, "features/index.md"), "utf8")
  const entries = index.split("\n").filter((line) => line.startsWith("- [["))
  const ids = new Set<string>()
  const slugs = new Set<string>()
  expect(features.length).toBeGreaterThan(0)
  expect(entries).toHaveLength(features.length)
  for (const path of features) {
    const info = metadata(path)
    const slug = info.value("slug")
    expect(slug).toBe(basename(path, ".md"))
    const prefix = `- [[${slug}|${info.value("name")}]] (${slug}) — ${info.value("status")}、危険度${info.value("risk")}。`
    expect(
      entries.filter((line) => line.startsWith(prefix)),
      path,
    ).toHaveLength(1)
    ids.add(info.value("id"))
    slugs.add(slug)
  }
  expect(ids.size).toBe(features.length)
  expect(slugs.size).toBe(features.length)
})

test("法令と機能のどちらからたどっても同じ組が得られる", () => {
  const byFeature = features.flatMap((path) =>
    metadata(path)
      .list("laws")
      .map((law) => law + "/" + basename(path, ".md")),
  )
  const byLaw = laws.flatMap((path) => {
    const info = metadata(path)
    expect(info.value("term")).toBe(basename(path, ".md"))
    expect(new URL(info.value("source")).protocol, path).toBe("https:")
    return info.list("features").map((slug) => info.value("term") + "/" + slug)
  })
  expect(byLaw.sort()).toEqual(byFeature.sort())
})

test("機能ごとの既定値と権限がAPIの登録と一致する", () => {
  const registered = PERMISSION_CATALOG.map((entry) => String(entry.key))
  const featureKeys = features.flatMap((path) => {
    const info = metadata(path)
    const permissions = info.list("permissions")
    expect
      .soft(
        permissions.filter((key) => !registered.includes(key)),
        path,
      )
      .toEqual([])
    const keys = info.value("feature_key")
    const enablement = info.value("enablement")
    if (enablement === "required") {
      expect(keys, path).toBe("null")
      return []
    }
    return keys.split(", ").map((key) => {
      const owned = PERMISSION_CATALOG.filter((entry) => entry.featureKey === key)
      expect
        .soft(
          owned.filter((entry) => !permissions.includes(entry.key)).map((entry) => entry.key),
          path,
        )
        .toEqual([])
      return enablement + "/" + key
    })
  })
  expect(featureKeys.sort()).toEqual(
    [
      ...Object.keys(featureRouteRegistry.default).map((key) => "default/" + key),
      ...Object.keys(featureRouteRegistry.optIn).map((key) => "opt-in/" + key),
    ].sort(),
  )
})
