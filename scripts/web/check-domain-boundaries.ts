import { coreRoot as root, owners as directories } from "./ownership"
import { globSync } from "node:fs"
import { readFileSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import ts from "typescript"

// 上から順に依存先を確定する。後続の所有者への参照は循環を作り得るため登録できない。
const dependencies: Record<string, readonly string[]> = {
  "system/audit": [],
  "system/integrations": [],
  "system/identity": ["system/audit", "system/integrations"],
  "system/authorization": ["system/audit", "system/identity"],
  "system/notifications": ["system/identity"],
  "system/workflow": ["system/audit", "system/identity", "system/authorization"],
  "system/delivery": ["system/audit", "system/identity", "system/authorization", "system/workflow"],
  "system/attachments": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/notifications",
    "system/workflow",
  ],
  "system/records": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "system/attachments",
  ],
  "company/ledger": ["system/workflow"],
  "company/audit": ["system/audit", "system/identity", "system/workflow", "company/ledger"],
  "company/employment": ["system/workflow", "company/ledger"],
  "company/workforce": [
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/ledger",
    "company/employment",
  ],
  "company/profiles": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "system/attachments",
    "company/ledger",
    "company/workforce",
  ],
  "company/organization": [
    "system/identity",
    "system/workflow",
    "system/records",
    "company/ledger",
    "company/employment",
    "company/workforce",
    "company/profiles",
  ],
  "company/personnel": [
    "system/audit",
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/ledger",
    "company/employment",
    "company/workforce",
    "company/profiles",
    "company/organization",
  ],
  "people/reviews": [
    "system/identity",
    "system/authorization",
    "system/workflow",
    "company/ledger",
    "company/workforce",
    "company/organization",
  ],
  "directory/customers": [],
  "directory/contacts": [],
  "people/surveys": [],
  "people/meetings": [],
  "people/development": [],
  "knowledge/library": [],
  "attendance/leave": [],
  "attendance/schedules": ["system/workflow"],
  "attendance/shifts": ["system/workflow"],
  "assets/inventory": [],
  "assets/bookings": [],
  "people/recognition": [],
  "sales/orders": [],
  "sales/quotations": [],
  "sales/activities": [],
  "sales/opportunities": [],
  "catalog/offerings": [],
  "operations/projects": ["system/audit"],
  "operations/tasks": ["system/audit", "system/identity", "system/workflow", "system/attachments"],
  "operations/work": [],
  "apps/collections": ["system/audit", "system/identity", "company/ledger", "company/workforce"],
}
// 文を準備するだけの公開操作。実行する側のインフラからのみ使う。
const statements: Record<string, readonly string[]> = {
  "company/employment": [
    "database/statements/company/personnel/lifecycle-changes",
    "database/statements/company/workforce/workforce-changes",
  ],
  "company/organization": [
    "database/statements/company/personnel/lifecycle-changes",
    "database/statements/company/profiles/profile-changes",
  ],
  "company/personnel": [
    "database/statements/company/employment/employment-changes",
    "database/statements/company/organization/assignment-changes",
    "database/statements/company/workforce/workforce-changes",
  ],
  "company/profiles": ["database/statements/company/ledger/journal-changes"],
  "company/workforce": [
    "database/statements/company/employment/employment-changes",
    "database/statements/company/ledger/journal-changes",
    "database/statements/company/personnel/lifecycle-changes",
    "database/statements/company/profiles/profile-changes",
  ],
  "system/attachments": [
    "database/statements/system/delivery/reconciliation-jobs",
    "database/statements/system/identity/account-changes",
  ],
  "system/authorization": ["database/statements/system/identity/account-changes"],
  "system/identity": ["database/statements/system/audit/session-rotation"],
  "system/records": ["database/statements/system/attachments/record-attachment"],
}
const owners = Object.keys(dependencies)
const publicDomain = /^domain\/(?:errors$|(?:definitions|catalogs|values|policies|schemas)\/)/
const publicInterface = /^(?:interface\/(?:ports|operations|queries)|configuration)\//
function owner(path: string) {
  return path.startsWith("lib/") ? "lib" : path.split("/").slice(0, 2).join("/")
}
// 業務の確定処理と履歴を同じバッチで保存する実装にだけ、文の準備を許す。
const journalWriters = new Set([
  "company/ledger/infrastructure/repositories/ledger-entry.repository.ts",
  "company/organization/infrastructure/adapters/organization/company-organization-resource-journal.adapter.ts",
  "company/organization/infrastructure/adapters/organization/initial-company-resource-journal.adapter.ts",
  "company/organization/infrastructure/repositories/organization/assignment-resource-adoption.repository.ts",
  "company/organization/infrastructure/repositories/organization/organization-profile-change.repository.ts",
  "company/organization/infrastructure/repositories/organization/organization-resource-adoption.repository.ts",
  "company/organization/infrastructure/repositories/organization/responsibility-resource-adoption.repository.ts",
  "company/personnel/infrastructure/adapters/employee-lifecycle/company-personnel-resource-journal.adapter.ts",
  "company/profiles/infrastructure/repositories/external-identities/external-identity-import.repository.ts",
  "company/workforce/infrastructure/adapters/employee/additional-employment-persistence.adapter.ts",
  "company/workforce/infrastructure/adapters/employee/published-initial-workforce.adapter.ts",
  "company/workforce/infrastructure/repositories/employee-resource-adoption/employee-resource-adoption.repository.ts",
])

export function inspectDependencies(sourcePath: string, source: string) {
  const file = sourcePath.replace(/^contexts\//, "")
  const database = file.startsWith("database/")
  const from = owner(file)
  if (!database && from !== "lib" && !owners.includes(from)) return [file + " 所有者が未登録です"]
  const errors: string[] = []
  const builder = file.startsWith("database/statements/")
  if (
    !database &&
    (file.includes("/infrastructure/schema/") || file.includes("/interface/statements/"))
  )
    errors.push(file + " にDB定義を置けません")
  if (builder && /\.(?:batch|run|exec|all|first|raw)\s*\(/.test(source))
    errors.push(file + " で文を実行しています")
  for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
    if (!fileName.startsWith(".") && !/^(@open-base\/core|@)\//.test(fileName)) continue
    const resolved = fileName.startsWith(".")
      ? relative(root, resolve(root, dirname(sourcePath), fileName))
      : relative(root, resolve(root, fileName.replace(/^(@open-base\/core|@)\//, "")))
    const path = resolved.replace(/^contexts\//, "").replace(/\.[jt]sx?$/, "")
    if (
      builder &&
      path !== "company/ledger/domain/definitions/company-organization-identity.definition"
    ) {
      errors.push(file + " → " + fileName)
      continue
    }
    if (database) {
      if (
        !path.startsWith("database/") &&
        !publicDomain.test(path.split("/").slice(2).join("/")) &&
        !path.startsWith("lib/")
      )
        errors.push(file + " → " + fileName)
      continue
    }
    const current = file.slice(from.length + 1)
    if (path.startsWith("database/")) {
      const allowed =
        current.startsWith("infrastructure/") || current.startsWith("interface/queries/")
      if (allowed && path.startsWith("database/schema/" + from + "/")) continue
      if (current.startsWith("infrastructure/") && statements[from]?.includes(path)) continue
      errors.push(file + " → " + fileName)
      continue
    }
    if (
      (path === "company/ledger/interface/operations/open-ledger-entries" &&
        file !== "company/organization/interface/operations/open-company-ledger.ts") ||
      (path === "company/ledger/interface/operations/open-company-resource-journal" &&
        !journalWriters.has(file))
    ) {
      errors.push(file + " → " + fileName)
      continue
    }
    const to = owner(path)
    if (to === "lib" || from === to) continue
    const target = path.slice(to.length + 1).replace(/\.tsx?$/, "")
    const published =
      publicDomain.test(target) || (!current.startsWith("domain/") && publicInterface.test(target))
    if (!published || !dependencies[from]?.includes(to)) errors.push(file + " → " + fileName)
  }
  return errors
}

if (import.meta.main) {
  const errors: string[] = []
  for (const name of new Set([...directories, ...owners])) {
    if (!directories.includes(name) || !owners.includes(name))
      errors.push("所有者の登録不一致 " + name)
  }
  for (const [index, name] of owners.entries()) {
    for (const target of dependencies[name]) {
      if (!owners.slice(0, index).includes(target)) errors.push(name + " → " + target)
    }
  }
  for (const file of globSync("**/*.{ts,tsx}", { cwd: root })) {
    if (/\.test(-support)?\.ts$/.test(file)) continue
    errors.push(...inspectDependencies(file, readFileSync(resolve(root, file), "utf8")))
  }
  if (errors.length) {
    console.error(errors.join("\n"))
    process.exit(1)
  }
  console.log(owners.length + " 件の所有境界を確認しました")
}
