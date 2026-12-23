import { coreRoot as root, owners as directories, sharedCompanyLibraries } from "./ownership"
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
  "system/delivery": ["system/audit", "system/identity", "system/authorization", "system/workflow"],
  "system/attachment": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/notification",
    "system/workflow",
  ],
  "system/record": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "system/attachment",
  ],
  "company/kernel": [],
  "company/revision": ["system/workflow", "company/kernel"],
  "company/audit": [
    "system/audit",
    "system/identity",
    "system/workflow",
    "company/kernel",
    "company/revision",
  ],
  "company/employment": ["system/workflow", "company/kernel", "company/revision"],
  "company/workforce": [
    "system/identity",
    "system/authorization",
    "system/workflow",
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
    "company/workforce",
  ],
  "company/organization": [
    "system/audit",
    "system/authorization",
    "system/identity",
    "system/workflow",
    "system/record",
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
    "company/profile",
  ],
  "company/personnel": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/kernel",
    "company/revision",
    "company/employment",
    "company/workforce",
    "company/profile",
    "company/organization",
  ],
  "company/officer": ["company/kernel", "company/revision", "company/workforce"],
  "external/organization": [],
  "external/person": [],
  "external/affiliation": ["external/organization", "external/person"],
  "external/contact": ["external/organization", "external/person", "external/affiliation"],
  "external/counterparty": ["external/organization", "external/person"],
  "catalog/offering": [],
  "goal/objective": ["company/organization", "company/workforce", "company/kernel"],
  "commerce/opportunity": ["external/counterparty"],
  "commerce/activity": ["commerce/opportunity"],
  "commerce/quotation": ["external/counterparty", "catalog/offering", "commerce/opportunity"],
  "commerce/order": ["system/workflow", "commerce/quotation"],
  "commerce/contract": ["system/attachment", "external/counterparty"],
  "commerce/purchase": ["system/workflow", "external/counterparty", "commerce/contract"],
  "commerce/inventory": ["catalog/offering", "commerce/order", "commerce/purchase"],
  "commerce/target": ["goal/objective", "commerce/opportunity", "commerce/order"],
  "work/project": [
    "system/audit",
    "external/counterparty",
    "catalog/offering",
    "goal/objective",
    "commerce/order",
  ],
  "work/plan": ["work/project"],
  "asset/equipment": [],
  "asset/booking": ["asset/equipment"],
  "asset/license": ["external/counterparty", "commerce/contract"],
  "asset/vehicle": [],
  "safety/driving": ["asset/vehicle"],
  "accounting/tax": ["external/counterparty"],
  "accounting/journal": [
    "system/attachment",
    "system/workflow",
    "external/counterparty",
    "accounting/tax",
  ],
  "accounting/budget": ["system/workflow", "accounting/journal"],
  "accounting/fixed-asset": ["system/workflow", "accounting/journal"],
  "accounting/expense": [
    "system/attachment",
    "system/workflow",
    "external/counterparty",
    "accounting/tax",
    "accounting/journal",
  ],
  "accounting/invoice": [
    "system/workflow",
    "external/counterparty",
    "external/contact",
    "commerce/contract",
    "commerce/order",
    "accounting/tax",
    "accounting/journal",
  ],
  "governance/shareholder": ["external/organization", "external/person"],
  "governance/resolution": ["company/kernel", "company/officer", "governance/shareholder"],
  "compliance/incident": [
    "system/notification",
    "company/kernel",
    "company/workforce",
    "company/profile",
    "system/identity",
  ],
  "support/inquiry": [
    "system/identity",
    "system/authorization",
    "external/organization",
    "external/person",
    "external/contact",
    "external/counterparty",
    "compliance/incident",
  ],
  "compliance/privacy": [
    "system/workflow",
    "external/organization",
    "external/person",
    "governance/shareholder",
  ],
  "talent/review": [
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/kernel",
    "company/revision",
    "company/workforce",
    "company/organization",
  ],
  "talent/survey": [],
  "talent/meeting": [],
  "talent/development": [],
  "knowledge/document": [],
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
  "talent/recruitment": ["system/workflow"],
  "work/task": ["system/audit", "system/identity", "system/workflow", "system/attachment"],
  "work/routine": [
    "system/audit",
    "system/authorization",
    "system/identity",
    "company/kernel",
    "company/organization",
    "company/workforce",
  ],
  "governance/regulation": [
    "system/workflow",
    "company/kernel",
    "company/workforce",
    "system/notification",
    "company/profile",
    "system/attachment",
  ],
  "compliance/whistleblowing": [
    "system/workflow",
    "company/kernel",
    "company/workforce",
    "company/profile",
    "company/organization",
    "system/identity",
  ],
  "safety/health": ["system/workflow"],
  "safety/committee": [],
  "safety/accident": [],
  "app/collection": [
    "system/audit",
    "system/identity",
    "company/kernel",
    "company/revision",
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
    "database/statements/company/employment/employment-changes",
    "database/statements/company/employment/lifecycle-changes",
    "database/statements/company/organization",
    "database/statements/company/workforce",
  ],
  "company/profile": ["database/statements/company/revision"],
  "company/workforce": [
    "database/statements/company/employment/employment-changes",
    "database/statements/company/employment/lifecycle-changes",
    "database/statements/company/revision",
  ],
  "system/attachment": [
    "database/statements/system/delivery",
    "database/statements/system/identity",
  ],
  "system/authorization": ["database/statements/system/identity"],
}
const owners = Object.keys(dependencies)
/** 依存先として許可された所有者から利用できる計算・検証・語彙。 */
const publicLibraries = new Set([
  "company/employment/lib/employment-status",
  "company/employment/lib/employment-type",
  "company/employment/lib/personnel-action-kind",
  "company/kernel/lib/company-id",
  "company/kernel/lib/company-locale",
  "company/kernel/lib/company-officer-attributes",
  "company/kernel/lib/company-organization-identity",
  "company/kernel/lib/employee-text",
  "company/kernel/lib/opaque-workforce-id",
  "company/kernel/lib/org-responsibility-type",
  "company/kernel/lib/workforce-id",
  "company/kernel/lib/workforce-id-validation",
  "company/organization/lib/assignment-manager-period",
  "company/organization/lib/company-procedure-workflow",
  "company/organization/lib/lifecycle-schedules",
  "company/organization/lib/organization-unit",
  "company/organization/lib/organization-unit-projection",
  "company/personnel/lib/lifecycle-types",
  "company/revision/lib/company-resource-type",
  "company/workforce/lib/employee-identity",
  "company/workforce/lib/company-permission-key",
  "company/workforce/lib/lifecycle-digest",
  "company/workforce/lib/org-assignment-type",
  "company/workforce/lib/workforce-period",
  "company/workforce/lib/workforce-responsibility-type",
  "company/workforce/lib/workforce-schedule",
  "system/attachment/lib/attachment-content-constants",
  "system/attachment/lib/attachment-evidence",
  "system/attachment/lib/attachment-preservation",
  "system/attachment/lib/attachment-preservation-snapshot",
  "system/attachment/lib/attachment-record-format",
  "system/attachment/lib/attachment-scan",
  "system/attachment/lib/attachment-status",
  "system/attachment/lib/record-payload-format",
  "system/audit/lib/audit-event",
  "system/audit/lib/restore-audit-event",
  "system/audit/lib/system-audit-action",
  "system/audit/lib/system-audit-disclosed-event",
  "system/audit/lib/system-audit-disclosure-policy",
  "system/authorization/lib/iam-role",
  "system/authorization/lib/system-feature-permission",
  "system/authorization/lib/system-permission",
  "system/delivery/lib/system-batch-job-status",
  "system/identity/lib/access-token-claims",
  "system/identity/lib/account-id",
  "system/identity/lib/account-status",
  "system/identity/lib/identity-id",
  "system/identity/lib/identity-provider",
  "system/identity/lib/identity-subject",
  "system/identity/lib/system-context",
  "system/identity/lib/system-read-authentication",
  "system/identity/lib/system-principal-secret-service",
  "system/workflow/lib/delegation-id",
  "system/workflow/lib/execution-authorization-id",
  "system/workflow/lib/execution-authorization-snapshot",
  "system/workflow/lib/consume-execution-authorization",
  "system/workflow/lib/procedure-key",
  "system/workflow/lib/proposal-id",
  "system/workflow/lib/proposal-series-id",
  "system/workflow/lib/proposal-snapshot",
  "system/workflow/lib/system-case",
  "system/workflow/lib/system-case-reference",
  "system/workflow/lib/system-case-snapshot",
  "system/workflow/lib/system-workflow-writer",
])

const publicDomain = /^domain\/(?:errors$|(?:values|services)\/)/
const publicInterface = /^(?:interface\/(?:ports|operations|queries)\/|permissions$)/
function owner(path: string) {
  return path.startsWith("lib/") ? "lib" : path.split("/").slice(0, 2).join("/")
}
// 業務の確定処理と履歴を同じバッチで保存する実装にだけ、文の準備を許す。
const journalWriters = new Set([
  "company/revision/infrastructure/repositories/company-revision.repository.ts",
  "company/organization/infrastructure/adapters/company-organization-resource-journal.adapter.ts",
  "company/organization/infrastructure/adapters/initial-company-resource-journal.adapter.ts",
  "company/organization/infrastructure/repositories/assignment-resource-adoption.repository.ts",
  "company/organization/infrastructure/repositories/organization-profile-change.repository.ts",
  "company/organization/infrastructure/repositories/organization-resource-adoption.repository.ts",
  "company/organization/infrastructure/repositories/responsibility-resource-adoption.repository.ts",
  "company/personnel/infrastructure/adapters/company-personnel-resource-journal.adapter.ts",
  "company/profile/infrastructure/repositories/external-identity-import.repository.ts",
  "company/workforce/infrastructure/adapters/additional-employment-persistence.adapter.ts",
  "company/workforce/interface/operations/published-initial-workforce.ts",
  "company/workforce/infrastructure/repositories/employee-resource-adoption.repository.ts",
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

export function inspectDependencies(sourcePath: string, source: string) {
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
    if (builder && path !== "company/kernel/lib/company-organization-identity") {
      errors.push(file + " → " + fileName)
      continue
    }
    if (database) {
      if (
        !path.startsWith("database/") &&
        !publicLibraries.has(path) &&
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
      if (
        allowed &&
        (isOwnDefinition("statements", from, path) || statements[from]?.includes(path))
      ) {
        continue
      }
      errors.push(file + " → " + fileName)
      continue
    }
    if (
      (path === "company/revision/interface/operations/open-company-revision-repository" &&
        file !== "company/organization/interface/operations/open-company-revisions.ts" &&
        !(current.startsWith("application/") && typeOnly)) ||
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
    // ユースケースは照会を呼ばない。ほかの業務に確かめることは入口が読んで Props で渡し、自分の部品は正しい層に置く。
    // 読み込んだ内容で決まる承認と監査だけは、基盤の公開操作を使う。
    if (
      current.startsWith("application/") &&
      !file.endsWith(".test.ts") &&
      target.startsWith("interface/") &&
      (from === to || !/^(?:system|company)\//.test(to))
    ) {
      errors.push(file + " ユースケースから interface を読めません → " + fileName)
      continue
    }
    if (to === "lib" || from === to) {
      continue
    }
    if (
      to.startsWith("company/") &&
      !from.startsWith("company/") &&
      target.startsWith("lib/") &&
      !sharedCompanyLibraries.has(path)
    ) {
      errors.push(file + " → " + fileName)
      continue
    }
    const published =
      publicLibraries.has(path) ||
      publicDomain.test(target) ||
      (!current.startsWith("domain/") && publicInterface.test(target))
    if (!published || !dependencies[from]?.includes(to)) {
      errors.push(file + " → " + fileName)
    }
  }
  return errors
}

if (import.meta.main) {
  const errors: string[] = []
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
  for (const file of globSync("**/*.{ts,tsx}", { cwd: root })) {
    if (file.startsWith("contexts/")) {
      errors.push(...inspectDomainPlacement(file))
    }
    if (/\.test(-support)?\.ts$/.test(file)) {
      continue
    }
    errors.push(...inspectDependencies(file, readFileSync(resolve(root, file), "utf8")))
  }
  if (errors.length) {
    console.error(errors.join("\n"))
    process.exit(1)
  }
  console.log(owners.length + " 件の所有境界を確認しました")
}
