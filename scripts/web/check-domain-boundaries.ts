import { coreRoot as root, owners as directories } from "./ownership"
import { readModuleReferences } from "./module-references"
import { globSync } from "node:fs"
import { readFileSync } from "node:fs"
import { relative, resolve } from "node:path"

// 業務をimportしてよい順に並べる。自分より上に並ぶ、登録した業務の公開操作だけをimportできる。下に並ぶ業務は循環を
// 作るため登録できない。順序の考え方は packages/core/src/contexts/README.md に書く。
const dependencies: Record<string, readonly string[]> = {
  "system/audit": [],
  "system/integration": [],
  "system/identity": ["system/audit", "system/integration"],
  "system/authorization": ["system/audit", "system/identity"],
  "system/notification": ["system/identity"],
  "system/workflow": ["system/audit", "system/identity", "system/authorization"],
  "system/delivery": [],
  "system/attachment": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
  ],
  "company/kernel": [],
  "company/revision": ["system/workflow", "company/kernel"],
  "company/audit": ["system/audit", "system/identity", "system/workflow", "company/kernel"],
  "company/employment": ["system/workflow", "company/kernel", "company/revision"],
  "company/workforce": [
    "system/identity",
    "company/kernel",
    "company/revision",
    "company/employment",
  ],
  "company/profile": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "system/attachment",
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
  ],
  "company/organization": [
    "system/audit",
    "system/authorization",
    "system/identity",
    "system/workflow",
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
    "company/profile",
  ],
  "company/procedure": [
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/kernel",
    "company/workforce",
    "company/profile",
    "company/organization",
  ],
  "company/personnel": [
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
    "company/profile",
    "company/organization",
    "company/procedure",
  ],
  "company/officer": ["company/kernel", "company/revision"],
  "company/calendar": [],
  "company/change": [
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
    "company/organization",
    "company/officer",
  ],
  "external/organization": [],
  "external/person": [],
  "external/screening": [],
  "external/affiliation": [],
  "external/contact": ["external/affiliation"],
  "external/counterparty": [],
  "external/bank-account": [],
  "external/credit-limit": ["system/workflow"],
  "catalog/offering": [],
  "goal/objective": [],
  "marketing/lead": [],
  "marketing/campaign": [],
  "accounting/tax": [],
  "accounting/journal": ["system/attachment", "system/workflow", "accounting/tax"],
  "commerce/opportunity": [],
  "commerce/quotation": ["external/counterparty", "catalog/offering", "commerce/opportunity"],
  "commerce/order": ["system/workflow", "commerce/quotation"],
  "commerce/contract": ["system/attachment", "system/workflow"],
  "commerce/activity": [],
  "commerce/purchase": ["system/workflow", "accounting/journal", "commerce/contract"],
  "commerce/signature": ["system/attachment"],
  "commerce/inventory": ["system/attachment"],
  "commerce/target": ["commerce/opportunity"],
  "work/project": [],
  "work/plan": ["work/project"],
  "asset/equipment": [],
  "asset/booking": [],
  "asset/license": [],
  "asset/vehicle": [],
  "safety/driving": [],
  "accounting/budget": ["system/workflow", "accounting/journal"],
  "accounting/fixed-asset": ["system/workflow", "accounting/journal"],
  "accounting/expense": [
    "system/attachment",
    "system/workflow",
    "accounting/tax",
    "accounting/journal",
  ],
  "accounting/billing": ["work/project"],
  "accounting/invoice": [
    "accounting/billing",
    "system/workflow",
    "accounting/tax",
    "accounting/journal",
  ],
  "accounting/revenue": ["work/project", "accounting/journal"],
  "accounting/profitability": [
    "catalog/offering",
    "accounting/journal",
    "commerce/order",
    "commerce/purchase",
    "commerce/inventory",
    "work/project",
    "accounting/expense",
    "accounting/revenue",
  ],
  "accounting/payroll": [],
  "accounting/payment-request": [
    "system/attachment",
    "system/workflow",
    "external/bank-account",
    "commerce/purchase",
  ],
  "governance/shareholder": ["system/attachment"],
  "governance/resolution": ["system/attachment", "company/kernel", "company/officer"],
  "compliance/incident": [
    "system/attachment",
    "system/notification",
    "company/kernel",
    "company/workforce",
    "company/profile",
    "system/identity",
  ],
  "support/feedback": [
    "system/identity",
    "system/authorization",
    "system/notification",
    "company/workforce",
    "company/organization",
  ],
  "support/inquiry": [],
  "compliance/privacy": ["system/workflow", "governance/shareholder"],
  "talent/review": [
    "system/identity",
    "system/workflow",
    "company/kernel",
    "company/revision",
    "company/workforce",
    "company/organization",
    "company/procedure",
  ],
  "talent/survey": [],
  "talent/meeting": [],
  "talent/development": [],
  "chat/conversations": [],
  "knowledge/document": [],
  "knowledge/file": ["system/attachment", "work/project"],
  "knowledge/announcement": [
    "company/kernel",
    "company/workforce",
    "company/profile",
    "system/notification",
  ],
  "attendance/leave": [],
  "attendance/schedule": ["system/workflow"],
  "attendance/shift": ["system/workflow"],
  "talent/recognition": [],
  "talent/recruitment": ["system/attachment", "system/workflow"],
  "work/task": ["system/identity", "system/workflow", "system/attachment"],
  "work/routine": ["system/authorization", "system/identity"],
  "governance/regulation": [
    "system/workflow",
    "company/kernel",
    "company/workforce",
    "system/notification",
    "company/profile",
    "system/attachment",
  ],
  "compliance/whistleblowing": [
    "system/attachment",
    "system/workflow",
    "company/kernel",
    "company/workforce",
    "company/profile",
  ],
  "safety/health": ["system/attachment", "system/workflow"],
  "safety/committee": ["system/attachment"],
  "safety/accident": ["system/attachment"],
  "app/collection": [
    "system/audit",
    "system/identity",
    "company/kernel",
    "company/workforce",
    "system/authorization",
    "company/organization",
  ],
}
// 他の所有者の表へ書く文を準備する公開操作。実行する側のインフラからのみ使う。
// 依存と同じく、上に並ぶ所有者の文だけを登録できる。
const statements: Record<string, readonly string[]> = {
  "company/organization": [
    "database/statements/company/employment/lifecycle-changes",
    "database/statements/company/profile",
  ],
  "company/personnel": [
    "database/statements/company/employment/lifecycle-changes",
    "database/statements/company/organization",
  ],
  "company/profile": ["database/statements/company/revision"],
  "system/attachment": ["database/statements/system/identity"],
  "system/authorization": ["database/statements/system/identity"],
}
const owners = Object.keys(dependencies)
const publicDomain = /^domain\/(?:errors$|(?:values|services)\/)/
const publicInterface = /^(?:interface\/(?:ports|operations|queries)\/|permissions$)/
function owner(path: string) {
  return path.startsWith("lib/") ? "lib" : path.split("/").slice(0, 2).join("/")
}
// 業務の確定処理と履歴を同じバッチで保存する実装にだけ、文の準備を許す。
const journalWriters = new Set([
  "company/revision/infrastructure/repositories/company-revision.repository.ts",
  "company/organization/infrastructure/repositories/company-bootstrap.repository.ts",
  "company/organization/infrastructure/repositories/organization-profile-change.repository.ts",
  "company/organization/infrastructure/repositories/organization-unit-change.repository.ts",
  "company/personnel/infrastructure/adapters/personnel-action-completion.adapter.ts",
  "company/personnel/infrastructure/adapters/personnel-action-statements.adapter.ts",
  "company/profile/infrastructure/repositories/external-identity-import.repository.ts",
])

/** ドメインをエンティティ、値、サービスと所有者のエラー定義に限る。テストの置き場所も同じ。 */
export function inspectDomainPlacement(sourcePath: string) {
  const file = sourcePath.replace(/^contexts\//, "")
  const local = file.split("/").slice(2).join("/")
  if (file.startsWith("database/") || !local.startsWith("domain/")) {
    return []
  }
  return !/^domain\/(?:errors\.ts$|(?:entities|services|values)\/)/.test(local) ||
    /\.(?:definition|catalog|policy|schema)(?:\.test)?\.ts$/.test(local)
    ? [file + " はエンティティ、値、サービスに分けてください"]
    : []
}

/** 表や文の定義は、一つなら `<所有者>.ts`、複数なら `<所有者>/` に置く。 */
function isOwnDefinition(kind: "schema" | "statements", owner: string, path: string) {
  const definition = `database/${kind}/${owner}`
  return path === definition || path.startsWith(`${definition}/`)
}

/** 本番コードに残る参照だけを依存の許可表に置く。ほかの所有者が準備した文はパス単位で検査する。 */
export function inspectDependencyCoverage(
  registered: Readonly<Record<string, readonly string[]>>,
  used: ReadonlySet<string>,
) {
  const errors: string[] = []
  for (const [from, targets] of Object.entries(registered)) {
    const seen = new Set<string>()
    for (const to of targets) {
      const edge = from + " → " + to
      if (seen.has(to)) {
        errors.push("重複した依存 " + edge)
      }
      if (!used.has(edge)) {
        errors.push("未使用の依存 " + edge)
      }
      seen.add(to)
    }
  }
  return errors
}

export function inspectDependencies(sourcePath: string, source: string, used?: Set<string>) {
  const file = sourcePath.replace(/^contexts\//, "")
  const database = file.startsWith("database/")
  const from = owner(file)
  if (!database && from !== "lib" && !owners.includes(from)) {
    return [file + " 所有者が未登録です"]
  }
  const errors: string[] = []
  const current = file.slice(from.length + 1)
  // 所有者の lib に置いた部品は、保存処理、HTTP、公開操作の実体を持たない。型だけの公開境界は使える。
  const component = current.startsWith("lib/") && !file.endsWith(".test.ts")
  const builder = file.startsWith("database/statements/")
  if (
    !database &&
    (file.includes("/infrastructure/schema/") || file.includes("/interface/statements/"))
  ) {
    errors.push(file + " にDB定義を置けません")
  }
  if (builder && /\.(?:batch|run|exec|all|first|raw)\s*\(/.test(source)) {
    errors.push(file + " で文を実行しています")
  }
  const { references, unresolved } = readModuleReferences(file, source)
  errors.push(...unresolved.map((reason) => file + " " + reason))
  for (const { specifier: fileName, typeOnly } of references) {
    if (fileName.startsWith(".")) {
      errors.push(file + " 所有境界を迂回する相対import: " + fileName)
      continue
    }
    if (component && /^(?:hono|drizzle-orm|xlsx|xlsx-js-style)(?:\/|$)/.test(fileName)) {
      errors.push(file + " → " + fileName)
      continue
    }
    if (!/^(@open-base\/core|@)\//.test(fileName)) {
      continue
    }
    const resolved = relative(root, resolve(root, fileName.replace(/^(@open-base\/core|@)\//, "")))
    const path = resolved.replace(/^contexts\//, "").replace(/\.[jt]sx?$/, "")
    if (builder && path !== "company/kernel/domain/values/company-organization-id.value") {
      errors.push(file + " → " + fileName)
      continue
    }
    if (database) {
      if (
        !path.startsWith("database/") &&
        !publicDomain.test(path.split("/").slice(2).join("/")) &&
        !path.startsWith("lib/")
      ) {
        errors.push(file + " → " + fileName)
      }
      continue
    }
    if (path.startsWith("database/")) {
      const allowed = /^(?:infrastructure|interface\/(?:queries|operations))\//.test(current)
      if (allowed && isOwnDefinition("schema", from, path)) {
        continue
      }
      if (allowed && isOwnDefinition("statements", from, path)) {
        continue
      }
      if (allowed && statements[from]?.includes(path)) {
        used?.add(from + " → " + path)
        continue
      }
      errors.push(file + " → " + fileName)
      continue
    }
    if (
      (path === "company/revision/interface/operations/open-company-revision-repository" &&
        file !== "company/organization/interface/operations/open-company-revisions.ts") ||
      (path === "company/revision/interface/operations/company-resource-journal" &&
        !journalWriters.has(file))
    ) {
      errors.push(file + " → " + fileName)
      continue
    }
    const to = owner(path)
    const target = path.slice(to.length + 1).replace(/\.tsx?$/, "")
    if (
      component &&
      /^(?:application|infrastructure|interface|permissions)(?:\/|$)/.test(target) &&
      !(typeOnly && target.startsWith("interface/ports/"))
    ) {
      errors.push(file + " → " + fileName)
      continue
    }
    // ユースケースは公開の入口を呼ばない。ほかの業務に確かめることは入口が読んで Props で渡し、同じバッチで保存する
    // ものは自分の infrastructure が組み合わせる。所有者による例外は無い。
    if (
      current.startsWith("application/") &&
      !file.endsWith(".test.ts") &&
      target.startsWith("interface/")
    ) {
      errors.push(file + " ユースケースから interface を読めません → " + fileName)
      continue
    }
    if (to === "lib" || from === to) {
      continue
    }
    const published =
      publicDomain.test(target) || (!current.startsWith("domain/") && publicInterface.test(target))
    if (!published || !dependencies[from]?.includes(to)) {
      errors.push(file + " → " + fileName)
    } else {
      used?.add(from + " → " + to)
    }
  }
  return errors
}

/** 業務一覧の分類とその直後の所有者を実ディレクトリに照合する。 */
export function inspectOwnerIndex(source: string, registered: readonly string[]) {
  const documented = [...source.matchAll(/^- ([a-z-]+)。([a-z-]+(?:、[a-z-]+)*)。/gm)].flatMap(
    ([, category, list]) => list.split("、").map((key) => category + "/" + key),
  )
  const missing = new Set(registered)
  const errors: string[] = []
  for (const owner of documented) {
    if (!missing.delete(owner)) {
      errors.push(".docs/contexts.md の未登録または重複した所有者 " + owner)
    }
  }
  return [...errors, ...[...missing].map((owner) => ".docs/contexts.md への記載漏れ " + owner)]
}

if (import.meta.main) {
  const errors: string[] = []
  errors.push(
    ...inspectOwnerIndex(
      readFileSync(resolve(root, "../../../.docs/contexts.md"), "utf8"),
      directories,
    ),
  )
  for (const name of new Set([...directories, ...owners])) {
    if (!directories.includes(name) || !owners.includes(name)) {
      errors.push("所有者の登録不一致 " + name)
    }
  }
  for (const [index, name] of owners.entries()) {
    for (const target of dependencies[name]) {
      if (!owners.slice(0, index).includes(target)) {
        errors.push(name + " → " + target)
      }
    }
    for (const path of statements[name] ?? []) {
      const target = path.split("/").slice(2, 4).join("/")
      if (!owners.slice(0, index).includes(target)) {
        errors.push(name + " → " + path)
      }
    }
  }
  const used = new Set<string>()
  for (const file of globSync("**/*.{ts,tsx}", { cwd: root })) {
    if (file.startsWith("contexts/")) {
      errors.push(...inspectDomainPlacement(file))
    }
    if (/\.test(-support)?\.ts$/.test(file)) {
      continue
    }
    errors.push(...inspectDependencies(file, readFileSync(resolve(root, file), "utf8"), used))
  }
  errors.push(
    ...inspectDependencyCoverage(dependencies, used),
    ...inspectDependencyCoverage(statements, used),
  )
  if (errors.length) {
    console.error(errors.join("\n"))
    process.exit(1)
  }
  console.log(owners.length + " 件の所有境界を確認しました")
}
