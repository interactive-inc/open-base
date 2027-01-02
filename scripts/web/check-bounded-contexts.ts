/**
 * 38の境界（`.docs/boundaries`）の間の依存を確かめる。境界の中の集約どうしは check-domain-boundaries.ts が見る。
 *
 * - 全ての集約は、一つの境界だけに属する。
 * - 境界の外から使えるのは、相手の公開の操作と照会（interface）、公開の言葉（domain/values）、操作が返す
 *   失敗（domain/errors）、権限の名前だけ。相手の規則（domain/services、entities）、ユースケース、保存の実装には触れない。
 * - 下の登録より依存を増やさず、使わなくなった登録は消す。上に並ぶ境界だけを使えるので、循環しない。
 */
import { globSync, readFileSync } from "node:fs"
import { basename, resolve } from "node:path"
import { readModuleReferences } from "./module-references"
import { coreRoot, owners } from "./ownership"

const MAP = resolve(import.meta.dirname, "../../.docs/boundaries")

/** 境界と、使ってよい相手。使う相手を先に並べる。 */
export const boundaries: Readonly<Record<string, readonly string[]>> = {
  audit: [],
  access: ["audit"],
  approval: ["audit", "access"],
  attachment: ["audit", "access", "approval"],
  company: ["audit", "access", "approval"],
  collection: ["audit", "access", "company"],
  messaging: ["access"],
  asset: [],
  tax: [],
  ledger: ["approval", "attachment", "tax"],
  expense: ["approval", "attachment", "tax", "ledger"],
  feedback: ["access", "company", "messaging"],
  fleet: [],
  goal: [],
  governance: ["attachment", "company"],
  incident: ["access", "attachment", "company", "messaging"],
  inventory: ["attachment"],
  delivery: [],
  knowledge: ["attachment", "company", "messaging"],
  payroll: [],
  cash: [],
  people: [],
  privacy: ["approval", "governance"],
  billing: ["approval", "tax", "ledger", "delivery"],
  catalog: [],
  contract: ["approval", "attachment"],
  party: ["approval"],
  procurement: ["approval", "attachment", "ledger", "contract", "party"],
  sales: ["approval", "catalog", "party"],
  profitability: [
    "ledger",
    "expense",
    "inventory",
    "delivery",
    "billing",
    "catalog",
    "procurement",
    "sales",
  ],
  recruitment: ["approval", "attachment"],
  regulation: ["approval", "attachment", "company", "messaging"],
  review: ["access", "approval", "company"],
  safety: ["approval", "attachment"],
  support: [],
  whistleblowing: ["approval", "attachment", "company"],
  work: ["access", "approval", "attachment"],
  attendance: ["approval"],
}

const published =
  /^(?:interface\/(?:ports|operations|queries)\/|domain\/(?:values\/|errors$)|permissions$)/

type Source = Readonly<{ path: string; text: string }>

/** 境界の地図の Front Matter から、集約がどの境界に属するかを読む。 */
export function readMembership(documents: readonly Source[], registered: readonly string[]) {
  const membership = new Map<string, string>()
  const errors: string[] = []

  for (const document of documents) {
    const boundary = basename(document.path, ".md")

    for (const context of document.text.match(/^contexts: (.+)$/m)?.[1]?.split(/, */) ?? []) {
      if (membership.has(context)) {
        errors.push(`${context} が二つの境界に属しています`)
      }

      if (!registered.includes(context)) {
        errors.push(`${boundary}: ${context} という集約はありません`)
      }

      if (!context.startsWith(boundary + "/")) {
        errors.push(`${context} は、境界 ${boundary} のフォルダにありません`)
      }

      membership.set(context, boundary)
    }
  }

  return {
    membership,
    errors: [
      ...errors,
      ...registered
        .filter((context) => !membership.has(context))
        .map((context) => `${context} がどの境界にも属していません`),
    ],
  }
}

/** 登録の並びと、地図との一致。 */
export function inspectRegistry(
  registered: Readonly<Record<string, readonly string[]>>,
  membership: ReadonlyMap<string, string>,
) {
  const names = Object.keys(registered)
  const documented = new Set(membership.values())

  return [
    ...names
      .filter((name) => !documented.has(name))
      .map((name) => `${name} が境界の地図にありません`),
    ...[...documented]
      .filter((name) => !names.includes(name))
      .map((name) => `${name} が登録にありません`),
    ...names.flatMap((name, index) =>
      (registered[name] ?? [])
        .filter((target) => !names.slice(0, index).includes(target))
        .map((target) => `${name} → ${target} は、並びに逆らう依存です`),
    ),
  ]
}

/** 一つのファイルから、境界の外への参照を読む。 */
export function inspectFile(
  file: Source,
  membership: ReadonlyMap<string, string>,
  registered: Readonly<Record<string, readonly string[]>>,
  used: Set<string>,
) {
  const from = membership.get(file.path.split("/").slice(0, 2).join("/"))
  const errors: string[] = []

  for (const { specifier } of readModuleReferences(file.path, file.text).references) {
    const parts = specifier
      .replace(/^@open-base\/core\//, "")
      .replace(/\.[jt]s$/, "")
      .split("/")
    const to = membership.get(parts.slice(0, 2).join("/"))

    if (!specifier.startsWith("@open-base/core/") || to === undefined || to === from) {
      continue
    }

    if (!published.test(parts.slice(2).join("/"))) {
      errors.push(`${file.path} は、境界 ${to} の中身を使っています: ${specifier}`)
    }

    if (from === undefined || !registered[from]?.includes(to)) {
      errors.push(`${file.path} に、登録の無い依存があります: ${from} → ${to}`)
    }

    used.add(`${from} → ${to}`)
  }

  return errors
}

export function collectBoundaryViolations() {
  const { membership, errors } = readMembership(
    globSync("*.md", { cwd: MAP }).map((path) => ({
      path,
      text: readFileSync(resolve(MAP, path), "utf8"),
    })),
    owners,
  )
  const used = new Set<string>()
  const contexts = resolve(coreRoot, "contexts")
  const files = globSync("**/*.ts", { cwd: contexts }).filter(
    (path) => !/\.test(?:-support)?\.ts$/.test(path),
  )

  return [
    ...errors,
    ...inspectRegistry(boundaries, membership),
    ...files.flatMap((path) =>
      inspectFile(
        { path, text: readFileSync(resolve(contexts, path), "utf8") },
        membership,
        boundaries,
        used,
      ),
    ),
    ...Object.entries(boundaries).flatMap(([from, targets]) =>
      targets
        .filter((to) => !used.has(`${from} → ${to}`))
        .map((to) => `使っていない依存の登録です: ${from} → ${to}`),
    ),
  ]
}

if (import.meta.main) {
  const violations = collectBoundaryViolations()

  if (violations.length > 0) {
    console.error(violations.join("\n"))
    process.exit(1)
  }

  console.log(`${Object.keys(boundaries).length} の境界の依存を確認しました`)
}
