import { coreRoot, webRoot, composed, routeOwner } from "./ownership"
import { DatabaseSync } from "node:sqlite"
import { z } from "zod"
import { globSync, readdirSync, readFileSync } from "node:fs"
import { relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"
import { executeSql } from "./sql-statements"
import { probeSchemaReferences } from "./probe-schema-references"

function foreignTables(database: DatabaseSync, table: string) {
  return database
    .prepare('SELECT "table" FROM pragma_foreign_key_list(?)')
    .all(table)
    .map((row) => z.string().parse(row.table))
}

const PROJECT_ROOT = resolve(import.meta.dirname, "../../apps/web")

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")

const MIGRATIONS_FILE = relative(PROJECT_ROOT, MIGRATIONS_ROOT)

/** 表とビューの宣言。最新の版の表は `catalogHeadTable` が `sqliteTable` を包むので、その呼び出しも宣言として読む。 */
const TABLE_DECLARATION_PATTERN =
  /(?:sqliteTable|sqliteView|catalogHeadTable)\(\s*["'`]([a-z][a-z0-9_]*)["'`]/gu
const TABLE_WRITE_PATTERN =
  /\b(?:insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+["\x60[]?([a-z][a-z0-9_]*)/giu
const TABLE_REFERENCE_PATTERN =
  /\b(?:from|join|into|update|references|table(?:\s+if\s+(?:not\s+)?exists)?)\s+["`]?([a-z][a-z0-9_]*)/giu

type TableOwnershipViolation = Readonly<{
  file: string
  reason: string
}>

function isTestFile(file: string): boolean {
  return /\.test\.tsx?$|\.test-support\.ts$|(^|\/)test\//u.test(file)
}

/**
 * 依存方向は 業務 -> company -> system の一方向とする。
 * 同じcontextは常に許可し、業務から別の業務、基盤から業務、systemからcompanyを拒否する。
 */
export function canOwnerReference(source: string, target: string): boolean {
  if (source === target) {
    return true
  }
  if (source === "auth" || source === "lib" || target === "auth") {
    return false
  }
  if (target.startsWith("system/") || target === "system") {
    return true
  }
  return isCompany(target) && source !== "system" && !source.startsWith("system/")
}

function isFoundation(name: string) {
  return name === "system" || name.startsWith("system/") || isCompany(name)
}
function isCompany(name: string) {
  return name === "company" || name.startsWith("company/")
}

/**
 * Better Authが所有するtable。製品のcomposition（src/auth.ts）が設定し、contextは読み書きしない。
 * contextのtableを外部キーで参照せず、contextからも参照されないことを下の検査で確かめる。
 */
const AUTH_TABLES: ReadonlySet<string> = new Set([
  "account",
  "deviceCode",
  "passkey",
  "rateLimit",
  "session",
  "user",
  "verification",
])
/** SQLだけが読み書きし、Drizzleに定義の無い表とビューの所有者。Drizzleに定義を足したら、ここから外す。 */
const UNDECLARED_TABLE_OWNERS: Readonly<Record<string, readonly string[]>> = {
  "company/audit": ["company_audit_event_details"],
  "company/revision": ["company_resource_effective_periods"],
  "work/project": ["project_current"],
  "system/authorization": ["system_group_members"],
  "system/delivery": [
    "system_dead_letters",
    "system_inbox_messages",
    "system_jobs",
    "system_operation_receipts",
    "system_outbox_messages",
  ],
  "system/integration": [
    "system_external_assertions",
    "system_integration_exchanges",
    "system_reconciliation_items",
    "system_reconciliation_runs",
  ],
  // 記録の保全は廃止した。導入先に残る記録を消さないため、表だけを残す。
  "system/record": [
    "system_preserved_records",
    "system_record_coverage_entries",
    "system_record_coverage_pages",
    "system_record_disclosure_policies",
    "system_record_retirement_attachment_pins",
    "system_record_retirement_plans",
    "system_record_retirement_receipts",
    "system_record_source_freezes",
    "system_record_source_retirements",
  ],
}

const SOFT_REFERENCE_COLUMN_PATTERN = /^([a-z][a-z0-9_]*)_(?:id|code|key|number)$/u

function referencedTableNames(stem: string): string[] {
  return [stem, `${stem}s`, `${stem}es`, stem.replace(/y$/u, "ies")]
}

/**
 * 外部キーを持たない列名だけの参照も、別の業務の記録を指していれば直接依存として拒否する。
 * `<記録>_id` や `<記録>_code` の記録名が、別の業務が所有するtable名と一致する列を検出する。
 * 業務間の関連は所有contextが解釈しない不透明な参照か、API compositionのread modelで表す。
 */
export function inspectSoftReferences(
  table: string,
  owner: string,
  columns: ReadonlyArray<string>,
  owners: ReadonlyMap<string, string>,
): TableOwnershipViolation[] {
  if (isFoundation(owner)) {
    return []
  }
  const violations: TableOwnershipViolation[] = []
  for (const column of columns) {
    const stem = SOFT_REFERENCE_COLUMN_PATTERN.exec(column)?.[1]
    if (stem === undefined) {
      continue
    }
    const names = referencedTableNames(stem)
    const referenced = [...owners].find(
      ([candidate, target]) =>
        target !== owner && !isFoundation(target) && names.includes(candidate),
    )
    if (referenced === undefined) {
      continue
    }
    violations.push({
      file: MIGRATIONS_FILE,
      reason: `${owner} の ${table}.${column} が ${referenced[1]} の ${referenced[0]} を列名で参照しています`,
    })
  }
  return violations
}

const API_COMPOSITION = "api-composition"

/** 業務はCompanyの保存先を公開operation経由で使う。外部キーによる参照整合性は許可する。 */
export function canSourceQueryOwner(_file: string, source: string, target: string): boolean {
  // API compositionは複数contextのread modelを束ねるため、業務とSystemのtableは読める。
  if (source !== API_COMPOSITION && !canOwnerReference(source, target)) {
    return false
  }
  if (!isCompany(target) || isCompany(source)) {
    return true
  }
  return false
}

/** SQL文字列が参照するtableのうち、所有者が依存方向に反するものを検出する。 */
export function inspectTableReferences(
  file: string,
  sourceContext: string,
  sourceText: string,
  owners: ReadonlyMap<string, string>,
): TableOwnershipViolation[] {
  const violations = new Map<string, TableOwnershipViolation>()
  const sourceFile = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true)

  function visit(node: ts.Node): void {
    if (
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isStringLiteral(node)
    ) {
      for (const match of node.text.matchAll(TABLE_WRITE_PATTERN)) {
        const table = match[1]?.toLowerCase()
        if (!table) {
          continue
        }
        const owner = owners.get(table)
        if (owner && owner !== sourceContext) {
          violations.set(table, {
            file,
            reason: sourceContext + " から " + owner + " の " + table + " への直接書き込み",
          })
        }
      }
      for (const match of node.text.matchAll(TABLE_REFERENCE_PATTERN)) {
        const table = match[1]?.toLowerCase()
        if (table === undefined) {
          continue
        }
        const owner = owners.get(table)
        if (owner === undefined || canSourceQueryOwner(file, sourceContext, owner)) {
          continue
        }
        violations.set(table, {
          file,
          reason: `${sourceContext} が ${owner} の table を SQL で直接参照しています: ${table}`,
        })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return [...violations.values()]
}

function listProductionSources() {
  const sources: { context: string; path: string }[] = []
  for (const root of [coreRoot, webRoot]) {
    for (const file of globSync("**/*.ts", { cwd: root })) {
      if (isTestFile(file)) {
        continue
      }
      const [category, name] = file.split("/")
      const context =
        root === coreRoot
          ? category === "lib"
            ? "lib"
            : category === "database"
              ? name === "schema" || name === "statements"
                ? file.replace(/\.ts$/, "").split("/").slice(2, 4).join("/")
                : API_COMPOSITION
              : file.split("/").slice(1, 3).join("/")
          : category === "routes"
            ? composed.has(name.replace(/\.ts$/, ""))
              ? API_COMPOSITION
              : routeOwner(name)
            : category === "api"
              ? API_COMPOSITION
              : null
      if (context) {
        sources.push({ context, path: resolve(root, file) })
      }
    }
  }
  return sources
}

/** 決定045。表や所有者どうしを一括で許さず、必要な読み取りと更新列に限る。 */
const REQUIRED_ACCESSES = new Map([
  ["project_revisions", ["project_order_confirmed READ order_catalog_revisions"]],
  [
    "order_catalog_revisions",
    [
      "order_not_allocated READ project_current",
      "order_contract_limit READ contract_catalog_revisions",
    ],
  ],
  ["invoice_revisions", ["invoice_order_confirmed READ order_catalog_revisions"]],
  ["inventory_order_lines", ["inventory_order_lines READ order_catalog_revisions"]],
  ["inventory_movements", ["inventory_issue_order_confirmed READ order_catalog_revisions"]],
  [
    "inventory_dispatch_revisions",
    ["inventory_dispatch_order_confirmed READ order_catalog_revisions"],
  ],
  [
    "task_revisions",
    [
      "task_submit_evidence UPDATE system_attachments.status",
      "task_submit_evidence UPDATE system_attachments.linked_at",
    ],
  ],
])

const GROUP_MEMBER_TABLES = new Set([
  "company_units",
  "company_assignments",
  "company_employees",
  "company_unit_members",
])

export function inspectSchemaReferences(
  database: DatabaseSync,
  owners: ReadonlyMap<string, string>,
) {
  const violations = new Set<string>()
  const missing = new Set<string>()
  for (const [source, accesses] of REQUIRED_ACCESSES) {
    if (owners.has(source)) {
      for (const access of accesses) {
        missing.add(source + " / " + access)
      }
    }
  }

  const errors = probeSchemaReferences(database, (ref) => {
    const owner = owners.get(ref.source)
    const target = owners.get(ref.target)
    if (!owner || !target || owner === target) {
      return
    }
    if (ref.action === "READ") {
      if (canOwnerReference(owner, target)) {
        return
      }
      // 所属でロールを決めるビューだけが会社の表を読む。above はその中の再帰の共通表式。
      if (
        (ref.source === "system_group_members" ||
          (ref.source === "system_account_role_bindings" && ref.via === "above")) &&
        GROUP_MEMBER_TABLES.has(ref.target)
      ) {
        return
      }
    }
    const column = ref.action === "UPDATE" ? "." + ref.column : ""
    const access = `${ref.via} ${ref.action} ${ref.target}${column}`
    const path = ref.source + " / " + access
    if (REQUIRED_ACCESSES.get(ref.source)?.includes(access)) {
      missing.delete(path)
      return
    }
    violations.add(`${owner} から ${target} への未登録の参照 ${path}`)
  })
  return [
    ...errors,
    ...violations,
    ...Array.from(missing, (path) => "必要な参照がありません " + path),
  ]
}

/**
 * 全migrationを適用した構造とproduction sourceのSQLを照合する。
 * import境界の検査はSQL文字列と外部キーによる他contextへの依存を検出できないため、
 * ビューやトリガーを含めて、別の所有者に依存する箇所を検査する。
 */
function collectTableOwnershipViolations(): TableOwnershipViolation[] {
  using database = new DatabaseSync(":memory:")
  const migrationFiles = readdirSync(MIGRATIONS_ROOT)
    .filter((file) => file.endsWith(".sql"))
    .sort()
  for (const file of migrationFiles) {
    executeSql(database, readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8"), `migration ${file}`)
  }
  const violations: TableOwnershipViolation[] = []
  const sources = listProductionSources()
  const declaredOwners = new Map<string, string>()
  function register(table: string, owner: string, file: string) {
    const existing = declaredOwners.get(table)
    if (existing && existing !== owner) {
      violations.push({
        file,
        reason: "テーブルの二重所有 " + table + " " + existing + " " + owner,
      })
    }
    declaredOwners.set(table, owner)
  }
  for (const source of sources) {
    for (const match of readFileSync(source.path, "utf8").matchAll(TABLE_DECLARATION_PATTERN)) {
      const table = match[1]
      if (table !== undefined) {
        register(table, source.context, source.path)
      }
    }
  }
  for (const [owner, tables] of Object.entries(UNDECLARED_TABLE_OWNERS)) {
    for (const table of tables) {
      if (declaredOwners.has(table)) {
        violations.push({
          file: import.meta.filename,
          reason: `Drizzleに定義のある表が、定義の無い表の一覧に残っています: ${table}`,
        })
      }
      register(table, owner, import.meta.filename)
    }
  }

  const tables = database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name",
    )
    .all()
    .map((row) => z.string().parse(row.name))

  const owners = new Map<string, string>()
  for (const table of tables) {
    if (AUTH_TABLES.has(table)) {
      for (const foreignTable of foreignTables(database, table)) {
        if (AUTH_TABLES.has(foreignTable)) {
          continue
        }
        violations.push({
          file: MIGRATIONS_FILE,
          reason: `Better Authのtableがcontextのtableを参照しています: ${table} -> ${foreignTable}`,
        })
      }
      owners.set(table, "auth")
      continue
    }
    const owner = declaredOwners.get(table) ?? null
    if (owner === null) {
      violations.push({
        file: MIGRATIONS_FILE,
        reason: `所有contextを決定できない table です: ${table}`,
      })
      continue
    }
    owners.set(table, owner)
  }

  for (const reason of inspectSchemaReferences(database, owners)) {
    violations.push({ file: MIGRATIONS_FILE, reason })
  }
  for (const [table, owner] of owners) {
    for (const foreignTable of foreignTables(database, table)) {
      const target = owners.get(foreignTable)
      if (!target) {
        violations.push({
          file: MIGRATIONS_FILE,
          reason: `${table} の外部キーが指す表がありません ${foreignTable}`,
        })
        continue
      }
      if (canOwnerReference(owner, target)) {
        continue
      }
      violations.push({
        file: MIGRATIONS_FILE,
        reason: `${owner} の ${table} が ${target} の ${foreignTable} へ外部キーで依存しています`,
      })
    }
    const columns = database
      .prepare("SELECT name FROM pragma_table_info(?)")
      .all(table)
      .map((column) => z.string().parse(column.name))
    violations.push(...inspectSoftReferences(table, owner, columns, owners))
  }

  for (const source of sources) {
    violations.push(
      ...inspectTableReferences(
        relative(PROJECT_ROOT, source.path),
        source.context,
        readFileSync(source.path, "utf8"),
        owners,
      ),
    )
  }

  return violations
}

if (import.meta.main) {
  const violations = collectTableOwnershipViolations()

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(`${violation.file}: ${violation.reason}`)
    }
    process.exit(1)
  }

  console.log("表、ビュー、トリガーの所有境界と登録した依存を確認しました")
}
