import { readFile as readLocalFile } from "node:fs/promises"
import { domains, httpOwners } from "./ownership"
import { toCoreSourceSpecifier } from "./core-specifier"
import { globSync } from "node:fs"
import { basename, dirname, resolve } from "node:path"
import { z } from "zod"

const PROJECT_ROOT = resolve(import.meta.dirname, "../../apps/web")
const AREAS = domains.join("|")
/** 参照先の分類（`lib` はwebの所有者表で引く）。分類の一覧は所有者の表と同じものを使う。 */
export const IMPORTED_CONTEXT = new RegExp(`^@\\/(?:contexts\\/)?(${AREAS}|lib)\\/([^/"']+)`)
export const CONTEXT_INFRASTRUCTURE = new RegExp(
  `^(?:@\\/contexts\\/(?:${AREAS})\\/[^/]+\\/infrastructure\\/|@system\\/infrastructure\\/)`,
)

const manifestSchema = z.strictObject({
  version: z.literal(2),
  groups: z.array(
    z.strictObject({
      routePrefix: z.string().regex(/^[a-z][a-z0-9.-]*$/),
      participants: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).min(2),
      routes: z.array(z.string().regex(/^[a-z][A-Za-z0-9.$-]*$/)).min(1),
      reason: z.string().min(1),
    }),
  ),
})

function routeBase(path: string): string {
  return basename(path).replace(/(?:\.test)?\.ts$/, "")
}

/** API rootを、明示した複数contextの永続的なHTTP compositionだけへ限定する。 */
export async function checkApiCompositionRoutes(
  projectRoot: string = PROJECT_ROOT,
): Promise<ReadonlyArray<string>> {
  const parsed = manifestSchema.safeParse(
    JSON.parse(
      await readLocalFile(resolve(projectRoot, "api-route-composition.manifest.json"), "utf8"),
    ),
  )
  if (!parsed.success) {
    return ["api-route-composition.manifest.json を解析できません"]
  }

  const groups = parsed.data.groups
  const violations: string[] = []
  const prefixes = groups.map((group) => group.routePrefix)
  const routeOwners = new Map<string, (typeof groups)[number]>()
  if (new Set(prefixes).size !== prefixes.length) {
    violations.push("API composition groupのroutePrefixが重複しています")
  }
  if (prefixes.some((prefix, index) => prefix !== prefixes.toSorted()[index])) {
    violations.push("API composition groupはroutePrefix順で宣言してください")
  }

  for (const group of groups) {
    if (new Set(group.participants).size !== group.participants.length) {
      violations.push(`${group.routePrefix} のparticipantsが重複しています`)
    }
    if (
      group.participants.some(
        (participant, index) => participant !== group.participants.toSorted()[index],
      )
    ) {
      violations.push(`${group.routePrefix} のparticipantsは昇順で宣言してください`)
    }
    if (group.routes.some((route, index) => route !== group.routes.toSorted()[index])) {
      violations.push(`${group.routePrefix} のroutesは昇順で宣言してください`)
    }
    for (const route of group.routes) {
      if (route !== group.routePrefix && !route.startsWith(`${group.routePrefix}.`)) {
        violations.push(`${group.routePrefix} にprefix外のrouteがあります: ${route}`)
      }
      if (routeOwners.has(route)) {
        violations.push(`API composition routeが重複宣言されています: ${route}`)
      } else {
        routeOwners.set(route, group)
      }
    }
  }

  const productionPaths: string[] = []
  const testPaths: string[] = []
  for (const path of globSync("src/routes/**/*.ts", { cwd: projectRoot })) {
    if (!routeOwners.has(routeBase(path.replace(/(?:\.d1)?\.test\.ts$/, ".ts")))) {
      continue
    }
    if (dirname(path) !== "src/routes") {
      violations.push(`API composition routeはflatに配置してください: ${path}`)
    } else if (path.endsWith(".test.ts")) {
      testPaths.push(path)
    } else {
      productionPaths.push(path)
    }
  }

  for (const path of productionPaths) {
    const owner = routeOwners.get(routeBase(path))
    if (owner === undefined) {
      violations.push(`未宣言のAPI composition routeです: ${path}`)
      continue
    }

    const source = await readLocalFile(resolve(projectRoot, path), "utf8")
    // webはcoreをpackage名で参照する。core内と同じ `@/...` の形へそろえて判定する。
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) =>
      toCoreSourceSpecifier(match[1] ?? ""),
    )
    const importedContexts = new Set<string>()
    for (const specifier of imports) {
      const match = specifier.match(IMPORTED_CONTEXT)
      if (match === null) {
        continue
      }
      const context = match[1] === "lib" ? httpOwners[match[2] ?? ""] : match[1]
      if (context) {
        importedContexts.add(context.split("/")[0])
      }
    }
    const participants = new Set(owner.participants)
    for (const context of importedContexts) {
      if (!participants.has(context)) {
        violations.push(`${path} の未宣言participant importです: ${context}`)
      }
    }
    if (/\b(?:context|c)\.var\.database\b/.test(source)) {
      violations.push(`${path} がAPI routeからdatabaseへ直接アクセスしています`)
    }
    if (imports.some((specifier) => CONTEXT_INFRASTRUCTURE.test(specifier))) {
      violations.push(`${path} がContext Infrastructureを直接importしています`)
    }
    if (/^\s*(?:export\s+)?(?:async\s+)?function\s|^\s*(?:export\s+)?class\s/m.test(source)) {
      violations.push(`${path} がroute handler以外の関数またはclassを定義しています`)
    }
  }

  const productionRouteSet = new Set(productionPaths.map(routeBase))
  for (const route of routeOwners.keys()) {
    if (!productionRouteSet.has(route)) {
      violations.push(`manifestに実装のないAPI composition routeがあります: ${route}`)
    }
  }

  const productionPathSet = new Set(productionPaths)
  for (const testPath of testPaths) {
    // ローカルD1で検証するtestは *.d1.test.ts とし、同じproduction routeへ対応させる。
    const productionPath = testPath.replace(/(?:\.d1)?\.test\.ts$/, ".ts")
    if (!productionPathSet.has(productionPath)) {
      violations.push(`production routeとbasenameが一致しないtestです: ${testPath}`)
    }
  }

  return violations
}

if (import.meta.main) {
  const violations = await checkApiCompositionRoutes()
  if (violations.length > 0) {
    console.error(violations.join("\n"))
    process.exit(1)
  }
  console.log("API rootは宣言済みの永続composition routeだけです")
}
