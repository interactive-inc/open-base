/**
 * 何を実装し、何を実装しないかの判断が、全ての機能文書に結び付いていることを確かめる。
 *
 *   pnpm run lint:scope
 *
 * - 機能文書の「対象外」と「まだ持たないこと」の項目は、`.docs/scope` の項目を指す。
 * - 点数は1から4で、必須と任意の区分は「全社」「使い道」「価値」の点数から決まるものと一致する。
 * - 表と操作の数、承認か再認証の有無は、コードと一致する。
 * - 漏れたら取り消せない機能（漏えいの点が4）は、`all` では有効にならない。
 * - 必須の機能のcontextは、任意の機能のcontextをimportしない。
 */
import { globSync, readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import { namedOnlyFeatures } from "@/api/http/features/named-only-features"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"

const ROOT = resolve(import.meta.dirname, "../..")
const CORE = resolve(ROOT, "packages/core/src")
const SCORES = ["universal", "use", "value", "replaceable", "leak", "audit", "upkeep", "source"]
const STATUSES = ["持つ", "持たない", "候補"]
const BASES = ["保守者の決定", "採用した判断", "保守者の委任によりClaudeが決定", "提案"]

/** 四つの問いの答え。割れるは、保守者が残すと決めた実装済みの機能だけに使う。 */
const ANSWERS: Record<string, string[]> = {
  keep: ["事実", "仕組み", "計算", "割れる", "合わない"],
  common: ["はい", "いいえ"],
  truth: ["基盤", "外", "会社が選ぶ", "ほかの記録"],
}

const STOPS = ["残すか", "共通か", "正本はどこか", "無いと困るか", "無い"]

/** 必須から任意への今の依存。入口が答えか文を渡す形に直したら消す。増やさない。 */
const remainingDependencies = [
  "accounting/invoice → accounting/billing",
  "knowledge/file → work/project",
]

export type ScopeDocument = Readonly<{ path: string; text: string }>

const readField = (text: string, name: string) =>
  text.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1]?.trim()

/** 対象外の項目が、ある判断を指しているか。 */
export function inspectExclusions(document: ScopeDocument, entries: ReadonlySet<string>) {
  const violations: string[] = []
  let excluded = false

  for (const line of document.text.split("\n")) {
    if (line.startsWith("#")) {
      excluded = /対象外|持たない/.test(line)
      continue
    }

    if (!excluded || !line.startsWith("- ")) {
      continue
    }

    const targets = [...line.matchAll(/\[\[scope\/([a-z-]+)\|/g)].map((match) => match[1] ?? "")

    if (targets.length === 0) {
      violations.push(`${document.path}: 理由の無い項目です: ${line.slice(0, 40)}`)
    }

    for (const target of targets) {
      if (!entries.has(target)) {
        violations.push(`${document.path}: ${target} という判断はありません`)
      }
    }
  }

  return violations
}

/** 点数の範囲と、点数から決まる区分。 */
export function inspectScores(document: ScopeDocument) {
  const violations = SCORES.filter((name) => !/^[1-4]$/.test(readField(document.text, name) ?? ""))

  if (violations.length > 0) {
    return [`${document.path}: 1から4の点数がありません: ${violations.join(", ")}`]
  }

  const score = (name: string) => Number(readField(document.text, name))
  const tier = score("universal") >= 3 && score("use") >= 2 && score("value") >= 2 ? "必須" : "任意"

  return readField(document.text, "tier") === tier
    ? []
    : [`${document.path}: 点数から決まる区分は${tier}です`]
}

/** 四つの問いの答えが揃うか。 */
export function inspectAnswers(document: ScopeDocument) {
  return Object.entries(ANSWERS)
    .filter(([name, values]) => !values.includes(readField(document.text, name) ?? ""))
    .map(([name]) => `${document.path}: 四つの問いの答えがありません: ${name}`)
}

/** 一件の判断に、根拠、日付、理由、見直す条件が揃うか。 */
export function inspectEntry(document: ScopeDocument) {
  const violations: string[] = []
  const status = readField(document.text, "status") ?? ""
  const basis = readField(document.text, "basis") ?? ""
  const decided = readField(document.text, "decided") ?? ""

  if (!STATUSES.includes(status) || !BASES.includes(basis)) {
    violations.push(`${document.path}: status か basis が決まった値ではありません`)
  }

  if (basis === "提案" ? decided !== "未定" : !/^\d{4}-\d{2}-\d{2}$/.test(decided)) {
    violations.push(`${document.path}: 提案は未定、決定は日付を decided に書きます`)
  }

  const stopped = readField(document.text, "stopped_by") ?? ""

  if (!STOPS.includes(stopped) || (status === "候補" && stopped !== "無い")) {
    violations.push(`${document.path}: 止まった問いが無いか、候補なのに止まっています`)
  }

  if (status === "候補" && readField(document.text, "recommend") === undefined) {
    violations.push(`${document.path}: 候補には勧めを書きます`)
  }

  if (!/^## 理由\n\n\S/m.test(document.text) || !/^## 見直す条件\n\n\S/m.test(document.text)) {
    violations.push(`${document.path}: 理由と見直す条件を書きます`)
  }

  return violations
}

function readDocuments(pattern: string): ScopeDocument[] {
  return globSync(pattern, { cwd: ROOT })
    .sort()
    .map((path) => ({ path, text: readFileSync(resolve(ROOT, path), "utf8") }))
}

function countTables(context: string) {
  const files = globSync([`database/schema/${context}.ts`, `database/schema/${context}/**/*.ts`], {
    cwd: CORE,
  }).filter((file) => !file.endsWith(".test.ts"))

  return files.reduce(
    (sum, file) =>
      sum + [...readFileSync(resolve(CORE, file), "utf8").matchAll(/\bsqliteTable\(/g)].length,
    0,
  )
}

/** 実測の値。文書の値と違えば、正しい値を返す。 */
function inspectMeasured(document: ScopeDocument) {
  const slug = readField(document.text, "slug") ?? ""
  const contexts = readField(document.text, "context")?.split(", ") ?? []
  const tables = contexts.reduce((sum, context) => sum + countTables(context), 0)
  const operations = Object.values(operationRiskCatalog).filter((entry) => entry.feature === slug)
  const violations: string[] = []

  if (readField(document.text, "tables") !== String(tables)) {
    violations.push(`${document.path}: tables は ${tables} です`)
  }

  if (readField(document.text, "operations") !== String(operations.length)) {
    violations.push(`${document.path}: operations は ${operations.length} です`)
  }

  return violations
}

function inspectDependencies(documents: readonly ScopeDocument[]) {
  const tiers = new Map<string, string>()

  for (const document of documents) {
    for (const context of readField(document.text, "context")?.split(", ") ?? []) {
      // 同じcontextを必須の機能も使うなら、必須とみなす。
      if (tiers.get(context) !== "必須") {
        tiers.set(context, readField(document.text, "tier") ?? "")
      }
    }
  }

  const found = new Set<string>()

  for (const file of globSync("contexts/*/*/**/*.ts", { cwd: CORE })) {
    const from = file.split("/").slice(1, 3).join("/")

    if (file.includes(".test") || tiers.get(from) !== "必須") {
      continue
    }

    for (const match of readFileSync(resolve(CORE, file), "utf8").matchAll(
      /"@open-base\/core\/([a-z-]+\/[a-z-]+)\//g,
    )) {
      if (tiers.get(match[1] ?? "") === "任意") {
        found.add(`${from} → ${match[1]}`)
      }
    }
  }

  return [
    ...[...found]
      .filter((edge) => !remainingDependencies.includes(edge))
      .map((edge) => `必須から任意への依存です: ${edge}`),
    ...remainingDependencies
      .filter((edge) => !found.has(edge))
      .map((edge) => `もう無い依存です。登録から消してください: ${edge}`),
  ]
}

/** 漏えいの点が4の業務の機能キーと、名前を挙げたときだけ有効にするキーが一致するか。 */
export function inspectNamedOnly(features: readonly ScopeDocument[], named: ReadonlySet<string>) {
  const sensitive = new Set(
    features
      .filter((document) => readField(document.text, "leak") === "4")
      .flatMap((document) => readField(document.text, "feature_key")?.split(/, */) ?? [])
      .filter((key) => key !== "null"),
  )

  return [
    ...[...sensitive]
      .filter((key) => !named.has(key))
      .map((key) => `${key} は漏れたら取り消せないので、all から除きます`),
    ...[...named]
      .filter((key) => !sensitive.has(key))
      .map((key) => `${key} の漏えいの点は4ではありません`),
  ]
}

export function collectScopeViolations() {
  const features = readDocuments(".docs/features/*/*.md")
  const entries = readDocuments(".docs/scope/*.md").filter(
    (document) => basename(document.path) !== "index.md",
  )
  const slugs = new Set(entries.map((document) => basename(document.path, ".md")))
  const index = readFileSync(resolve(ROOT, ".docs/scope/index.md"), "utf8")

  return [
    ...features.flatMap((document) => [
      ...inspectExclusions(document, slugs),
      ...inspectScores(document),
      ...inspectAnswers(document),
      ...inspectMeasured(document),
      ...(/^- 持つ理由: \S[\s\S]*^- 使わない方がよい場合: \S/m.test(document.text)
        ? []
        : [`${document.path}: 持つ理由と、使わない方がよい場合を書きます`]),
    ]),
    ...entries.flatMap(inspectEntry),
    ...entries.flatMap(inspectAnswers),
    ...[...slugs]
      .filter((slug) => !index.includes(`[[scope/${slug}\\|`))
      .map((slug) => `.docs/scope/index.md: ${slug} が一覧にありません`),
    ...inspectDependencies(features),
    ...inspectNamedOnly(features, namedOnlyFeatures),
  ]
}

if (import.meta.main) {
  const violations = collectScopeViolations()

  if (violations.length > 0) {
    console.error(violations.join("\n"))
    process.exit(1)
  }

  console.log("機能の区分、点数、対象外の理由が揃っていることを確認しました")
}
