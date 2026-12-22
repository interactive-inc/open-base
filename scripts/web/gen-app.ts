/**
 * src/api/app.ts、src/api/runtime-app.ts、src/api/route-operations.ts をsrc/routes のファイル名から生成する。
 *
 *   pnpm run gen:app         # 生成して書き込む
 *   pnpm run gen:app --check # 生成結果と現在の生成物を比較する（差分があれば非ゼロ終了）
 *
 * app.ts は全route moduleを静的に import し、hc の型とテストの入口になる。
 * runtime-app.ts は Worker の入口が使う。同じ経路を同じ順序で登録するが、route module は
 * 要求された経路の分だけ動的 import で評価する。全moduleを評価すると isolate のメモリ上限を
 * 超え、isolate が要求ごとに作り直されて毎回全評価の CPU を払うため。
 * route-operations.ts は「METHOD /path」の一覧と各methodの `@authorization` を持つ。
 * 危険度の型付きカタログはこの一覧を鍵にし、宣言漏れを型と検査で止める。
 *
 * 手動登録をやめる理由は、登録漏れ＝ルート消失が運用規約でしか防げていなかったこと。
 * route.ts を足したのに app.ts へ書き忘れると、実装は存在するのに API から到達できず、
 * テストも「そのルートを呼ばない」だけなので緑のまま通り抜ける。
 *
 * ## 対応づけの規則
 *
 * - src/routes から HTTP method を export したファイルだけを登録する
 * - root直下のdot区切りrouteはdotをURLの`/`へ展開する
 *   (`company.capabilities.ts` -> `/company/capabilities`)
 * - `$param` は `:param` にする
 * - `*.test.ts` と、HTTP メソッドを export しない同居ヘルパは対象外
 * - middleware・エラーハンドラは手書きの `app-base.ts` が持つ。生成器は触らない
 *
 * 生成順は「同じメソッドで、同じセグメント数のとき、静的パスを動的パスより先に」出す。
 * Hono は同じ形の候補を登録順で解決するため、`/expenses/me` を `/expenses/:id` より
 * 後に登録すると `me` が id として食われる。この順序は規約ではなく生成器が保証する。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { domains } from "./ownership"
import { routeUrls, routeFiles as listRoutes } from "./flat-routes"
import { parseMethodDeclarations } from "./check-route-authorization"

const excludedRoutes = new Set<string>([
  "system.sessions.ts",
  "system.browser-login-codes.ts",
  "system.browser-sessions.ts",
  "system.cli-authorizations.ts",
  "system.cli-authorization-callback.ts",
  "system.cli-sessions.ts",
  "system.identity-sessions.ts",
  "system.oauth.mcp-grants.ts",
])
const SOURCE_ROOT = resolve(import.meta.dirname, "../../apps/web/src")
const APP_PATH = resolve(SOURCE_ROOT, "api/app.ts")
const RUNTIME_APP_PATH = resolve(SOURCE_ROOT, "api/runtime-app.ts")
const ROUTE_OPERATIONS_PATH = resolve(SOURCE_ROOT, "api/route-operations.ts")

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const
const ROUTES_PER_TYPE_PART = 48
const TYPE_HEAVY_ROUTE_PREFIXES = [
  "/company/application-requests",
  "/company/application-templates",
  "/company/approval-delegations",
  "/company/personnel-action-requests",
] as const
type Method = (typeof METHODS)[number]

type RouteRegistration = {
  /** "@/interface/routes/employees/$code/route" */
  module: string
  /** "/employees/:code" */
  url: string
  method: Method
  /** app.ts 内でこのモジュールに与える import 別名 */
  alias: string
  /** handler の直前の `@authorization` の宣言。無ければ null（宣言の検査が別に落とす）。 */
  authorization: string | null
}

/** ルートファイルが export している HTTP メソッドを読む。 */
export function exportedMethods(source: string): Method[] {
  const found: Method[] = []
  for (const method of METHODS) {
    const pattern = new RegExp(`^export const ${method}\\b`, "m")
    if (pattern.test(source)) {
      found.push(method)
    }
  }
  return found
}

export function contextUrls(file: string, contexts: ReadonlySet<string>) {
  const namespace = file.split(/[./]/)[0]
  const urls = routeUrls(file)
  if (!contexts.has(namespace) || urls.some((url) => url.split("/")[1] !== namespace)) {
    throw new Error("Unknown context namespace: " + file)
  }
  return urls
}

export async function collectRegistrations(): Promise<RouteRegistration[]> {
  const registrations: RouteRegistration[] = []
  const root = resolve(SOURCE_ROOT, "routes")
  const contexts = new Set<string>(domains)
  const files = listRoutes(root)
  for (const file of excludedRoutes) {
    if (!files.includes(file)) {
      throw new Error("Missing excluded route: " + file)
    }
  }
  for (const [index, file] of files.entries()) {
    if (excludedRoutes.has(file)) {
      continue
    }
    const source = readFileSync(resolve(root, file), "utf8")
    const methods = exportedMethods(source)
    if (!methods.length) {
      continue
    }
    const declared = new Map(
      parseMethodDeclarations(source).map((entry) => [entry.method, entry.declared]),
    )
    const module = "@/routes/" + file.replace(/\.tsx?$/, "")
    const alias = "route" + index
    for (const url of contextUrls(file, contexts)) {
      for (const method of methods) {
        registrations.push({
          module,
          url,
          method,
          alias,
          authorization: declared.get(method) ?? null,
        })
      }
    }
  }
  assertNoDuplicateRoutes(registrations)
  return registrations
}

/**
 * 動的セグメントの名前を伏せた形。`/a/:id` と `/a/:code` は Hono から見て同じ経路なので、
 * 重複判定はこの形で行う（URL 文字列そのままだと別物として通り抜ける）。
 */
export function toRouteShape(url: string): string {
  return url
    .split("/")
    .map((segment) => (segment.startsWith(":*") ? "*" : segment.startsWith(":") ? ":" : segment))
    .join("/")
}

/**
 * 同じ (メソッド, 経路) が二重に生えていないか。Hono は黙って先勝ちするので落とす。
 * パラメータ名だけが違う `/a/:id` と `/a/:code` も重複として扱う。
 */
function assertNoDuplicateRoutes(registrations: readonly RouteRegistration[]): void {
  const seen = new Map<string, RouteRegistration>()
  for (const registration of registrations) {
    const key = `${registration.method} ${toRouteShape(registration.url)}`
    const previous = seen.get(key)
    if (previous !== undefined) {
      const detail =
        previous.url === registration.url
          ? key
          : `${key}（${previous.url} と ${registration.url}、パラメータ名が違うだけで同じ経路）`
      throw new Error(
        `ルートが重複しています: ${detail}\n  ${previous.module}\n  ${registration.module}\n` +
          "同じ URL に同じメソッドを二重に定義できません。",
      )
    }
    seen.set(key, registration)
  }
}

/** 動的パターン pattern が具体パス concrete を飲み込むか。 */
function covers(pattern: string, concrete: string): boolean {
  const patternSegments = pattern.split("/").filter(Boolean)
  const concreteSegments = concrete.split("/").filter(Boolean)
  if (patternSegments.length !== concreteSegments.length) {
    return false
  }
  return patternSegments.every(
    (segment, index) =>
      (segment.startsWith(":") && !segment.startsWith(":*")) || segment === concreteSegments[index],
  )
}

/**
 * 並べ替えの結果、先に登録されたパターンが後のルートを覆っていないかを確かめる。
 *
 */
function assertNoShadowedRoutes(sorted: readonly RouteRegistration[]): void {
  for (const [index, registration] of sorted.entries()) {
    for (const earlier of sorted.slice(0, index)) {
      if (earlier.method !== registration.method) {
        continue
      }
      if (!earlier.url.includes(":")) {
        continue
      }
      if (earlier.url === registration.url) {
        continue
      }
      if (!covers(earlier.url, registration.url)) {
        continue
      }
      throw new Error(
        `ルートが覆い隠されています: ${registration.method} ${registration.url}\n` +
          `  先に登録される ${earlier.url} が飲み込みます。\n` +
          "  どちらかの URL を変えるか、登録順を明示してください。",
      )
    }
  }
}

/**
 * 静的パスを、それを覆いうる動的パスより先に置く。
 * 比較はセグメント単位で、静的（`:` で始まらない）を動的より先とする。
 *
 * 覆い隠しが起きないと言えるのは、**具体パスが完全に静的な場合に限る**。
 * 動的パターン D が静的パス S にマッチするとき、両者はセグメント数が等しく、
 * D が S と食い違う位置は必ず動的である（静的同士で食い違えばマッチしない）。
 * その最初の食い違い位置で比較器は「静的が先」を返すので、S は D より前に出る。
 *
 */
export function sortRegistrations(
  registrations: readonly RouteRegistration[],
): RouteRegistration[] {
  return [...registrations].sort((left, right) => {
    const leftSegments = left.url.split("/").filter(Boolean)
    const rightSegments = right.url.split("/").filter(Boolean)
    const shared = Math.min(leftSegments.length, rightSegments.length)

    for (let index = 0; index < shared; index++) {
      const leftSegment = leftSegments[index] ?? ""
      const rightSegment = rightSegments[index] ?? ""
      if (leftSegment === rightSegment) {
        continue
      }
      const leftDynamic = leftSegment.startsWith(":")
      const rightDynamic = rightSegment.startsWith(":")
      // 同じ位置で静的と動的が競合したら、静的を先に登録する。
      if (leftDynamic !== rightDynamic) {
        return leftDynamic ? 1 : -1
      }
      if (leftDynamic && rightDynamic) {
        if (leftSegment.startsWith(":*") !== rightSegment.startsWith(":*")) {
          return leftSegment.startsWith(":*") ? 1 : -1
        }
        continue
      }
      return leftSegment < rightSegment ? -1 : 1
    }

    if (leftSegments.length !== rightSegments.length) {
      return leftSegments.length - rightSegments.length
    }
    return METHODS.indexOf(left.method) - METHODS.indexOf(right.method)
  })
}

/** 整形器の print width。これを超える登録行は整形器と同じ形にあらかじめ折る。 */
const LINE_WIDTH = 100

/**
 * 登録 1 行を描く。1 行に収まらないときは整形器（`vp check`）が作るのと同じ複数行の形で出す。
 * 生成結果がそのまま整形済みでないと、`pnpm run gen:app` の直後に `vp check` が落ちて、
 * 直すと今度は `gen:app:check` が落ちる、という行き場のない状態になる。
 */
export function renderRegistration(registration: RouteRegistration): string {
  const method = registration.method.toLowerCase()
  const handler = `...${registration.alias}.${registration.method}`
  const line = `  .${method}("${registration.url}", ${handler})`

  if (line.length <= LINE_WIDTH) {
    return line
  }

  return `  .${method}(\n    "${registration.url}",\n    ${handler},\n  )`
}

const HEADER = `// このファイルは \`pnpm run gen:app\` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。
`

export function renderApp(registrations: readonly RouteRegistration[]): string {
  const sorted = sortRegistrations(registrations)
  assertNoShadowedRoutes(sorted)

  const modules = new Map<string, string>()
  for (const registration of sorted) {
    modules.set(registration.module, registration.alias)
  }
  const imports = [...modules.entries()]
    .sort((left, right) => (left[0] < right[0] ? -1 : 1))
    .map(([module, alias]) => `import * as ${alias} from "${module}"`)
    .join("\n")

  const routeParts: RouteRegistration[][] = []
  let currentPart: RouteRegistration[] = []
  const flushCurrentPart = () => {
    if (currentPart.length === 0) {
      return
    }
    routeParts.push(currentPart)
    currentPart = []
  }
  for (const registration of sorted) {
    const typeHeavy = TYPE_HEAVY_ROUTE_PREFIXES.some((prefix) =>
      registration.url.startsWith(prefix),
    )
    if (typeHeavy) {
      flushCurrentPart()
      routeParts.push([registration])
      continue
    }
    currentPart.push(registration)
    if (currentPart.length === ROUTES_PER_TYPE_PART) {
      flushCurrentPart()
    }
  }
  flushCurrentPart()
  const partDefinitions = routeParts.map((part, index) => renderRoutePart(part, index)).join("\n\n")
  const appChain = routeParts.map((_, index) => `  .route("/", routePart${index})`).join("\n")
  const clientPartTypes = routeParts
    .map(
      (_, index) => `type ApiClientPart${index} = ReturnType<typeof hc<typeof routePart${index}>>`,
    )
    .join("\n")
  const clientType = routeParts.map((_, index) => `ApiClientPart${index}`).join(" &\n  ")

  return `${HEADER}
import { hc } from "hono/client"
import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
${imports}

${partDefinitions}

export const app = createAppBase()
${appChain}

export type AppType = typeof app

/**
 * routeを小さなHono appへ分割し、hc の型計算を再帰上限内で済ませた Client 型。
 * web/cli はこの型と AppType を type-only で import し、自前の hc<AppType>() に渡す。
 * 実行時に app 本体（全ルート）を消費側のバンドルへ引き込まないよう、ファクトリは置かない。
 */
${clientPartTypes}
export type ApiClient = ${clientType}
`
}

function renderRoutePart(part: readonly RouteRegistration[], index: number): string {
  const only = part.length === 1 ? part[0] : undefined
  if (only === undefined) {
    return `const routePart${index} = createRouteApp()\n${part.map(renderRegistration).join("\n")}`
  }

  const method = only.method.toLowerCase()
  const prefix = `const routePart${index} = createRouteApp().${method}(`
  const oneLine = `${prefix}"${only.url}", ...${only.alias}.${only.method})`
  if (oneLine.length <= 100) {
    return oneLine
  }

  return `${prefix}\n  "${only.url}",\n  ...${only.alias}.${only.method},\n)`
}

const RUNTIME_HEADER = `// このファイルは \`pnpm run gen:app\` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。
`

function renderLoader(alias: string, module: string): string {
  const declaration = `const ${alias}: RouteModuleLoader =`
  const line = `${declaration} () => import("${module}")`
  if (line.length <= LINE_WIDTH) {
    return line
  }
  // 整形器と同じく、宣言と矢印が1行に収まらなければ矢印の前でも折る。
  if (`${declaration} () =>`.length <= LINE_WIDTH) {
    return `${declaration} () =>\n  import("${module}")`
  }
  return `${declaration}\n  () =>\n    import("${module}")`
}

function renderRuntimeRoute(registration: RouteRegistration): string {
  const line = `  ["${registration.method}", "${registration.url}", ${registration.alias}],`
  if (line.length <= LINE_WIDTH) {
    return line
  }
  return `  [\n    "${registration.method}",\n    "${registration.url}",\n    ${registration.alias},\n  ],`
}

export function renderRuntimeApp(registrations: readonly RouteRegistration[]): string {
  const sorted = sortRegistrations(registrations)
  assertNoShadowedRoutes(sorted)

  const modules = new Map<string, string>()
  for (const registration of sorted) {
    modules.set(registration.module, registration.alias)
  }
  const loaders = [...modules.entries()]
    .sort((left, right) => (left[0] < right[0] ? -1 : 1))
    .map(([module, alias]) => renderLoader(alias, module))
    .join("\n")

  return `${RUNTIME_HEADER}
import { createAppBase } from "@/api/app-base"
import {
  lazyRouteHandlers,
  type RouteMethod,
  type RouteModuleLoader,
} from "@/api/http/lazy-route-handlers"

${loaders}

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
${sorted.map(renderRuntimeRoute).join("\n")}
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
`
}

const ROUTE_OPERATIONS_HEADER = `// このファイルは \`pnpm run gen:app\` が生成する。手で編集しない。
// 公開する操作と、各 handler の直前の \`@authorization\` の宣言。
// 操作ごとの危険度は api/http/risk/operation-risk.catalog.ts が宣言し、この一覧と型で一致させる。
`

function renderRouteOperation(registration: RouteRegistration): string {
  const key = `"${registration.method} ${registration.url}"`
  const value = `"${registration.authorization ?? "undeclared"}"`
  const line = `  ${key}: ${value},`
  if (line.length <= LINE_WIDTH) {
    return line
  }
  return `  ${key}:\n    ${value},`
}

/** 公開する操作の一覧。危険度の宣言の欠けと余りを型検査で失敗にするために使う。 */
export function renderRouteOperations(registrations: readonly RouteRegistration[]): string {
  const sorted = sortRegistrations(registrations)
  return `${ROUTE_OPERATIONS_HEADER}
export const routeOperations = {
${sorted.map(renderRouteOperation).join("\n")}
} as const

export type RouteOperation = keyof typeof routeOperations
`
}

// import されたとき（テスト等）に app.ts を書き換えないよう、実行はエントリ時に限る。
if (import.meta.main) {
  const registrations = await collectRegistrations()
  const outputs = [
    { path: APP_PATH, name: "app.ts", rendered: renderApp(registrations) },
    { path: RUNTIME_APP_PATH, name: "runtime-app.ts", rendered: renderRuntimeApp(registrations) },
    {
      path: ROUTE_OPERATIONS_PATH,
      name: "route-operations.ts",
      rendered: renderRouteOperations(registrations),
    },
  ]
  const checkOnly = process.argv.includes("--check")

  if (checkOnly) {
    const stale = outputs.filter(
      (output) => !existsSync(output.path) || readFileSync(output.path, "utf8") !== output.rendered,
    )
    const staleNames = stale.map((output) => output.name)
    if (staleNames.length > 0) {
      console.error(
        `${staleNames.join(", ")} が routes/ と一致していません。` +
          "`pnpm run gen:app` を実行してください。",
      )
      process.exit(1)
    }
    console.log(
      `app.ts、runtime-app.ts、route-operations.ts は最新です (${registrations.length} routes)`,
    )
  } else {
    for (const output of outputs) {
      mkdirSync(dirname(output.path), { recursive: true })
      writeFileSync(output.path, output.rendered)
    }
    console.log(
      `app.ts、runtime-app.ts、route-operations.ts を生成しました (${registrations.length} routes)`,
    )
  }
}
