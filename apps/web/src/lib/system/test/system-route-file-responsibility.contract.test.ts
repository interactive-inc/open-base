import { describe, expect, test } from "vitest"
import { globSync } from "node:fs"
import { systemRouteManifest } from "@/lib/system/route-manifest"

const contextDirectory = new URL("../../../", import.meta.url)

describe("System route file responsibility contract", () => {
  test("URLをdotで表すflat fileだけを許可する", () => {
    const files = [...globSync("routes/system.*.ts", { cwd: contextDirectory.pathname })].sort()

    expect(files.filter((file) => file.split("/").length !== 2)).toEqual([])
    expect(files.filter((file) => /\/(?:route|create-route)(?:\.test)?\.ts$/.test(file))).toEqual(
      [],
    )
  })

  test("一つのURLを一つのmoduleだけが所有する", () => {
    const moduleByUrl = new Map<string, Set<string>>()

    for (const route of systemRouteManifest) {
      const modulesForUrl = moduleByUrl.get(route.path) ?? new Set<string>()
      modulesForUrl.add(route.handler.module)
      moduleByUrl.set(route.path, modulesForUrl)
    }

    expect([...moduleByUrl.values()].filter((owners) => owners.size !== 1)).toEqual([])
  })

  test("manifestのURLとflat file名が同じURLを表す", () => {
    // flat file名からURLを導く生成appとmanifestのURLがずれると、生成appだけparamsが欠けて400になる
    const mismatches = systemRouteManifest
      .map((route) => ({
        path: route.path,
        module: route.handler.module,
        expected: `@/routes/${route.path.slice(1).replaceAll("/", ".").replaceAll(":", "$")}`,
      }))
      .filter((route) => route.module !== route.expected)

    expect(mismatches).toEqual([])
  })
})
