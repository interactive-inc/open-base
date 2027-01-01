/**
 * 操作の危険度の宣言が、公開する操作、機能文書、route が実際に当てている統制と一致することを確かめる。
 *
 *   pnpm run lint:operation-risk
 *
 * 宣言の欠けと余りは `operation-risk.catalog.ts` の `satisfies Record<keyof typeof routeOperations, ...>` が
 * 型検査で落とす。ここでは型で表せない一致を見る。
 *
 * - 機能の `slug` の一覧が `.docs/features` と一致し、宣言した操作の最も高い段階が機能文書の
 *   Front Matter の `risk` と一致する。
 * - 書き込みは機能に属する。認証の前に到達する重大の書き込みは資格を検証する操作に限る。
 * - route が `requireSystemStepUp` を使う handler は、宣言でも常に再認証を求める。route の中で
 *   `verifySystemStepUp` を呼ばない（本文で決まる再認証は宣言の `variants` が共通の入口で強制する）。
 * - 申請番号でSystemの承認を確かめる業務の処理（application で `application_number` を
 *   `authorize` へ渡すか、`ApprovedSubmission.verify` で確かめるもの）を呼ぶ handler だけが承認を宣言する。`requireBrowserDecision` を使う
 *   handler だけが人の判断を宣言する。
 * - 監査に残さない記録は、機能文書の危険度が低い業務だけが持つ。版の台帳は `target: null`、版を足さず今の行だけを
 *   書き換える表は、最後に直した人を行に書いて監査の文を並べないことで見分ける。
 *
 * 宣言と実際の統制の一致は静的な検査で、実行時の強制の代わりではない。強制は
 * `apps/web/src/api/http/risk/control-operation.ts` が担い、その試験が確かめる。
 */
import { globSync, readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import ts from "typescript"
import { routeFiles, routeUrls } from "./flat-routes"
import { parseMethodDeclarations } from "./check-route-authorization"
import { owners } from "./ownership"
import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { featureSlugs } from "@/api/http/risk/feature-slugs"
import type { OperationRiskEntry } from "@/api/http/risk/operation-risk-entry"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"
import { routeOperations } from "@/api/route-operations"
import { RiskLevelValue } from "@open-base/core/system/authorization/domain/values/risk-level.value"

const ROOT = resolve(import.meta.dirname, "../..")
const ROUTES = resolve(ROOT, "apps/web/src/routes")
const CONTEXTS = resolve(ROOT, "packages/core/src/contexts")
const FEATURES = resolve(ROOT, ".docs/features")

/** 検査で扱う宣言。機能の名前は文書の一覧と照合するので、カタログの型より広く受け取る。 */
export type CheckedOperationRiskEntry = Omit<OperationRiskEntry, "feature"> &
  Readonly<{ feature: string | null }>

type OperationRiskViolation = Readonly<{ operation: string; reason: string }>

export type OperationRiskInput = Readonly<{
  catalog: Readonly<Record<string, CheckedOperationRiskEntry>>
  operations: Readonly<Record<string, string>>
  featureSlugs: ReadonlyArray<string>
  /** 機能文書の `slug` と `risk`。 */
  features: ReadonlyMap<string, RiskLevelValue["name"]>
  /** 公開する操作の handler 本体。 */
  handlers: ReadonlyMap<string, string>
  /** 申請番号でSystemの承認を確かめる業務の処理の名前。 */
  approvalApplications: ReadonlyArray<string>
}>

const isAtLeast = (level: RiskLevelValue["name"], floor: RiskLevelValue["name"]) =>
  new RiskLevelValue({ name: level }).isAtLeast(floor)
const labelOf = (level: RiskLevelValue["name"]) => new RiskLevelValue({ name: level }).label
const levelsOf = (entry: CheckedOperationRiskEntry) => [
  entry.level,
  ...(entry.variants ?? []).map((variant) => variant.level),
]
const declaresApproval = (entry: CheckedOperationRiskEntry) =>
  entry.approval === true || (entry.variants ?? []).some((variant) => variant.approval === true)
const declaresDecision = (entry: CheckedOperationRiskEntry) =>
  entry.decision === true || (entry.variants ?? []).some((variant) => variant.decision === true)
const requiresStepUp = (entry: CheckedOperationRiskEntry) =>
  entry.stepUp === true || (entry.level === "critical" && entry.selfAuthenticating !== true)

/** 入力どうしの一致を確かめる。実際のファイルを読む部分と分け、欠けた宣言の拒否を試験できるようにする。 */
export function inspectOperationRisk(input: OperationRiskInput): OperationRiskViolation[] {
  const violations: OperationRiskViolation[] = []
  const report = (operation: string, reason: string) => violations.push({ operation, reason })

  for (const operation of Object.keys(input.operations)) {
    if (!(operation in input.catalog)) {
      report(operation, "危険度の宣言がありません")
    }
  }
  for (const operation of Object.keys(input.catalog)) {
    if (!(operation in input.operations)) {
      report(operation, "公開していない操作を宣言しています")
    }
  }

  const documented = [...input.features.keys()].sort()
  const declared = [...input.featureSlugs].sort()
  if (JSON.stringify(documented) !== JSON.stringify(declared)) {
    report("featureSlugs", "機能の一覧が .docs/features の slug と一致しません")
  }

  const highest = new Map<string, RiskLevelValue["name"]>()
  for (const [operation, entry] of Object.entries(input.catalog)) {
    const authorization = input.operations[operation]
    const method = operation.slice(0, operation.indexOf(" "))
    const write = method !== "GET" && entry.read !== true
    if (authorization === "undeclared") {
      report(operation, "@authorization の宣言がありません")
    }
    if (method === "GET" && entry.read === true) {
      report(operation, "GET は常に読み取りで、read を書きません")
    }
    if (write && entry.feature === null) {
      report(operation, "書き込みは機能に属します")
    }
    if (entry.selfAuthenticating === true && entry.feature !== "identity") {
      report(operation, "資格を検証する操作は認証とアカウントの機能に限ります")
    }
    if (write && authorization === "public" && requiresStepUp(entry)) {
      report(operation, "認証の前に到達する重大の書き込みは資格を検証する操作に限ります")
    }
    for (const variant of entry.variants ?? []) {
      if (!isAtLeast(variant.level, entry.level)) {
        report(operation, "variants は宣言した段階より低くできません")
      }
      if (Object.keys(variant.match).length === 0) {
        report(operation, "variants の条件が空です")
      }
    }
    if (entry.feature !== null) {
      for (const level of levelsOf(entry)) {
        const current = highest.get(entry.feature)
        if (current === undefined || isAtLeast(level, current)) {
          highest.set(entry.feature, level)
        }
      }
    }

    const body = input.handlers.get(operation)
    if (body === undefined) {
      continue
    }
    if (/\bverifySystemStepUp\b/.test(body)) {
      report(operation, "route の中で再認証を確かめず、宣言の variants で共通の入口に任せます")
    }
    if (/\brequireSystemStepUp\b/.test(body) && !requiresStepUp(entry)) {
      report(operation, "route は再認証を求めますが、宣言が再認証を求めていません")
    }
    const approves = callsApprovalApplication(body, input.approvalApplications)
    if (write && approves && !declaresApproval(entry)) {
      report(operation, "Systemの承認を確かめる処理を呼びますが、宣言が承認を求めていません")
    }
    if (declaresApproval(entry) && !approves) {
      report(operation, "承認を宣言していますが、route は承認を確かめる処理を呼びません")
    }
    if (/\brequireBrowserDecision\b/.test(body) !== declaresDecision(entry)) {
      report(operation, "人の判断の宣言と route の requireBrowserDecision が一致しません")
    }
  }

  for (const [feature, level] of highest) {
    const documentedLevel = input.features.get(feature)
    if (documentedLevel !== undefined && documentedLevel !== level) {
      report(
        feature,
        `宣言した操作の最も高い段階（${labelOf(level)}）が機能文書の危険度（${labelOf(documentedLevel)}）と一致しません`,
      )
    }
  }
  return violations
}

function readFeatures() {
  const features = new Map<string, RiskLevelValue["name"]>()
  const lowRiskContexts = new Set<string>()
  const index = readFileSync(resolve(FEATURES, "index.md"), "utf8")
  const rows = index.split("\n").filter((line) => line.startsWith("- [["))
  const expected = new Set<string>()
  const statuses: string[] = []
  const keys: string[] = []

  for (const file of globSync("*/*.md", { cwd: FEATURES })) {
    if (basename(file) === "index.md") {
      continue
    }
    const document = readFileSync(resolve(FEATURES, file), "utf8")
    const header = document.split(/^---\s*$/m)[1] ?? ""
    const field = (key: string) => {
      const value = header.match(new RegExp(`^${key}: +(.+)$`, "m"))?.[1]?.trim()
      if (!value) {
        throw new Error(`${file} の Front Matter に ${key} がありません`)
      }
      return value
    }
    const slug = field("slug")
    const risk = RiskLevelValue.fromLabel(field("risk"))
    const status = field("status")
    if (
      slug !== basename(file, ".md") ||
      features.has(slug) ||
      risk === null ||
      !["実装済", "一部", "未着手"].includes(status)
    ) {
      throw new Error(`${file} の slug、risk、status を確認してください`)
    }
    const remaining = document.split(/^## まだ持たないこと\s*$/m)[1]?.split(/^## /m)[0]
    if (status === "一部" && !remaining?.match(/^- \S/m)) {
      throw new Error(`${file} の「まだ持たないこと」に基盤に残る作業を列挙してください`)
    }
    features.set(slug, risk.name)
    statuses.push(status)
    expected.add(`- [[${slug}|${field("name")}]] (${slug}) — ${status}、危険度${risk.label}。`)
    for (const context of field("context").split(/, */)) {
      if (!owners.includes(context) && context !== "apps/web" && context !== "apps/web/worker") {
        throw new Error(`${file} の所有者 ${context} が存在しません`)
      }
      if (risk.name === "low") {
        lowRiskContexts.add(context)
      }
    }
    const enablement = field("enablement")
    const featureKey = field("feature_key")
    if (enablement === "required" && featureKey === "null") {
      continue
    }
    const registry =
      enablement === "default" ? featureRouteRegistry.default : featureRouteRegistry.optIn
    for (const key of featureKey.split(/, */)) {
      if (!["default", "opt-in"].includes(enablement) || !Object.hasOwn(registry, key)) {
        throw new Error(`${file} の有効化方法か機能キー ${key} が登録と一致しません`)
      }
      keys.push(key)
    }
  }
  const registered = [
    ...Object.keys(featureRouteRegistry.default),
    ...Object.keys(featureRouteRegistry.optIn),
  ]
  if (keys.toSorted().join() !== registered.toSorted().join()) {
    throw new Error("機能のキーに記載漏れか重複があります")
  }
  const counts = ["実装済", "一部", "未着手"].map(
    (status) => status + statuses.filter((value) => value === status).length,
  )
  if (!index.includes(`全${features.size}機能。${counts.join("、")}。`)) {
    throw new Error("機能一覧の件数が Front Matter と一致しません")
  }
  for (const row of rows) {
    if (!expected.delete(row.slice(0, row.indexOf("。") + 1))) {
      throw new Error(`機能一覧に重複か定義との違いがあります ${row.split("。")[0]}`)
    }
  }
  if (expected.size > 0) {
    throw new Error(`機能一覧に記載がありません ${[...expected].join("\n")}`)
  }
  const purposes = readFileSync(resolve(ROOT, ".docs/company-operations.md"), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("- [["))
    .join("\n")
  const remaining = new Set(features.keys())
  for (const [, slug] of purposes.matchAll(/\[\[([a-z0-9-]+)\|[^\]]+\]\]/g)) {
    if (!slug || !remaining.delete(slug)) {
      throw new Error(`会社の業務に重複か未登録の機能があります ${slug}`)
    }
  }
  if (remaining.size) {
    throw new Error(`会社の業務に機能が載っていません ${[...remaining].join(", ")}`)
  }
  return { features, lowRiskContexts }
}

/** 監査に残さない記録を持つファイルのうち、危険度が低いと宣言していない業務のものを返す。 */
export function inspectUnloggedStorages(
  storages: ReadonlyMap<string, string>,
  lowRiskContexts: ReadonlySet<string>,
): OperationRiskViolation[] {
  return [...storages]
    .filter(
      ([file, source]) =>
        (/\btarget:\s*null\b/.test(source) ||
          (/\bupdated_?by_?account_?id\b/i.test(source) && !source.includes(".audit("))) &&
        !lowRiskContexts.has(file.split("/").slice(0, 2).join("/")),
    )
    .map(([file]) => ({
      operation: file,
      reason: "監査に残さない記録は、危険度が低い業務だけが持てます",
    }))
}

function readStorages(): Map<string, string> {
  return new Map(
    globSync("*/*/infrastructure/**/*.ts", { cwd: CONTEXTS })
      .filter((file) => !file.endsWith(".test.ts"))
      .map((file) => [file, readFileSync(resolve(CONTEXTS, file), "utf8")]),
  )
}

function readHandlers(): Map<string, string> {
  const handlers = new Map<string, string>()
  for (const file of routeFiles(ROUTES)) {
    const source = readFileSync(resolve(ROUTES, file), "utf8")
    for (const declaration of parseMethodDeclarations(source)) {
      for (const url of routeUrls(file)) {
        handlers.set(`${declaration.method} ${url}`, declaration.body)
      }
    }
  }
  return handlers
}

function callsApprovalApplication(body: string, applications: readonly string[]) {
  if (!applications.some((name) => body.includes(name))) {
    return false
  }
  const source = ts.createSourceFile("handler.ts", body, ts.ScriptTarget.Latest, true)
  // 同名の変数を別のブロックや引数で隠す場合も、実際の参照先だけを調べる。
  const options = { noLib: true, noResolve: true }
  const host = ts.createCompilerHost(options)
  host.getSourceFile = (name) => (name === source.fileName ? source : undefined)
  const checker = ts.createProgram([source.fileName], options, host).getTypeChecker()
  function isApprovalInstance(target: ts.Expression): boolean {
    if (ts.isParenthesizedExpression(target)) {
      return isApprovalInstance(target.expression)
    }
    if (ts.isNewExpression(target)) {
      return ts.isIdentifier(target.expression) && applications.includes(target.expression.text)
    }
    if (!ts.isIdentifier(target)) {
      return false
    }
    const declaration = checker.getSymbolAtLocation(target)?.valueDeclaration
    if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) {
      return false
    }
    const initializer = declaration.initializer
    return ts.isNewExpression(initializer) && isApprovalInstance(initializer)
  }
  function calls(node: ts.Node): boolean {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "execute"
    ) {
      if (isApprovalInstance(node.expression.expression)) {
        return true
      }
    }
    return ts.forEachChild(node, calls) === true
  }
  return calls(source)
}

function readApprovalApplications(): string[] {
  const sources = new Map<string, string>()
  for (const file of globSync("*/*/{application,lib}/**/*.ts", { cwd: CONTEXTS })) {
    if (!file.endsWith(".test.ts")) {
      sources.set(
        "@open-base/core/" + file.slice(0, -3),
        readFileSync(resolve(CONTEXTS, file), "utf8"),
      )
    }
  }
  const checksApproval = (source: string) =>
    /\bapplication_number\b/.test(source) &&
    (/\bauthorize\(/.test(source) || /\bApprovedSubmission\.verify\(/.test(source))
  const applications: string[] = []
  for (const [file, source] of sources) {
    if (!file.includes("/application/")) {
      continue
    }
    const name = source.match(/^export class (\w+)/m)?.[1]
    if (!name) {
      continue
    }
    // 仕訳など、保存と一括処理が同じ承認検査を使う場合は、呼び出した共通処理も調べる。
    const usesApproval = [
      ...source.matchAll(/import \{([^{}]+)\} from "([^"]+\/lib\/[^"]+)"/g),
    ].some(
      ([, names, path]) =>
        checksApproval(sources.get(path ?? "") ?? "") &&
        names?.split(",").some((value) => {
          const fn = value.trim()
          return /^\w+$/.test(fn) && source.includes(fn + "(")
        }),
    )
    if (checksApproval(source) || usesApproval) {
      applications.push(name)
    }
  }
  return applications
}

export function collectOperationRiskViolations(): OperationRiskViolation[] {
  const docs = readFeatures()
  const operations = inspectOperationRisk({
    catalog: operationRiskCatalog,
    operations: routeOperations,
    featureSlugs,
    features: docs.features,
    handlers: readHandlers(),
    approvalApplications: readApprovalApplications(),
  })
  return [...operations, ...inspectUnloggedStorages(readStorages(), docs.lowRiskContexts)]
}

if (import.meta.main) {
  const violations = collectOperationRiskViolations()
  if (violations.length > 0) {
    console.error(`危険度の宣言に問題があります（${violations.length} 件）\n`)
    for (const violation of violations) {
      console.error(`  ${violation.operation}: ${violation.reason}`)
    }
    process.exit(1)
  }
  console.log(`危険度の宣言を確認しました（${Object.keys(operationRiskCatalog).length} 操作）`)
}
