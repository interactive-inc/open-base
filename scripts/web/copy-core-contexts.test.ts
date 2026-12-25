import { createHash } from "node:crypto"
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"
import corePackage from "../../packages/core/package.json"
import {
  copyContexts,
  extractTables,
  openFinalSchema,
  readSchemaObjects,
  writeTables,
} from "./copy-core-contexts"
import { isCorePackageSpecifier, toCoreSourceSpecifier } from "./core-specifier"
import { readModuleReferences } from "./module-references"
import { executeSql } from "./sql-statements"

const CORE_ROOT = resolve(import.meta.dirname, "../../packages/core")
const NOTIFICATION = "contexts/system/notification"

describe("contextの写し", () => {
  let out = ""
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), "copy-core-contexts-"))
    return () => rmSync(out, { recursive: true, force: true })
  })

  const read = (file: string) => readFileSync(join(out, file), "utf8")
  const manifest = () => JSON.parse(read("manifest.json"))
  const sources = () => globSync("src/**/*.ts", { cwd: out }).sort()

  test("入口の全部と、importで届くファイルだけを、中身を変えずに写す", () => {
    copyContexts(out, [NOTIFICATION, "lib/database/create-context.ts"])

    const files = sources()
    const entry = globSync(`src/${NOTIFICATION}/**/*.ts`, { cwd: CORE_ROOT }).filter(
      (file) => !file.includes(".test"),
    )
    expect(files).toEqual(
      expect.arrayContaining([
        ...entry,
        "src/lib/database/create-context.ts",
        "src/contexts/system/identity/domain/values/account-id.value.ts",
      ]),
    )
    expect(files.filter((file) => file.includes(".test"))).toEqual([])
    expect(files.filter((file) => /contexts\/(?!system\/)/.test(file))).toEqual([])

    for (const file of files) {
      expect(read(file)).toBe(readFileSync(join(CORE_ROOT, file), "utf8"))
      for (const { specifier } of readModuleReferences(file, read(file)).references) {
        if (isCorePackageSpecifier(specifier)) {
          expect(files).toContain(`src/${toCoreSourceSpecifier(specifier).slice(2)}.ts`)
        }
      }
    }
    expect(manifest()).toEqual({
      package: corePackage.name,
      version: corePackage.version,
      entries: [NOTIFICATION, "lib/database/create-context.ts"],
      files: Object.fromEntries(
        files.map((file) => [file, createHash("sha256").update(read(file)).digest("hex")]),
      ),
    })
    expect(Object.keys(manifest().files)).toEqual(files)
  })

  test("アカウントを指すだけの台帳を写しても、本人確認の表の定義は付いてこない", () => {
    copyContexts(out, ["contexts/catalog/offering"])
    expect(sources().filter((file) => file.startsWith("src/database/schema/system/"))).toEqual([
      "src/database/schema/system/identity/system-account.ts",
    ])
  })

  test("写し直すと、前に写して今回は要らないファイルだけを消す。入口を省くと同じ入口で写し直す", () => {
    copyContexts(out, [NOTIFICATION, "contexts/system/audit"])
    const before = sources()
    writeFileSync(join(out, "src/added.ts"), "export {}\n")

    const { removed } = copyContexts(out, [NOTIFICATION])
    expect(removed.length).toBeGreaterThan(0)
    expect(sources()).toEqual(
      [...before.filter((file) => !removed.includes(file)), "src/added.ts"].sort(),
    )
    expect(Object.keys(manifest().files)).not.toContain("src/added.ts")

    const again = read("manifest.json")
    rmSync(join(out, `src/${NOTIFICATION}/domain/entities/notification-message.entity.ts`))
    expect(copyContexts(out, []).removed).toEqual([])
    expect(read("manifest.json")).toBe(again)
    expect(sources()).toContain(
      `src/${NOTIFICATION}/domain/entities/notification-message.entity.ts`,
    )
  })

  test("写す先の中に書いた表のSQLを一覧に足し、写し直しても残し、無くなったSQLは次に書くときに外す", () => {
    const digest = (text: string) => createHash("sha256").update(text).digest("hex")
    copyContexts(out, [NOTIFICATION])
    const before = manifest()
    expect(before).not.toHaveProperty("tables")

    const first = join(out, "tables/first.sql")
    expect(writeTables(first, "SELECT 1;\n")).toBe(join(out, "manifest.json"))
    expect(read("tables/first.sql")).toBe("SELECT 1;\n")
    expect(manifest()).toEqual({ ...before, tables: { "tables/first.sql": digest("SELECT 1;\n") } })

    const recorded = read("manifest.json")
    copyContexts(out, [])
    expect(read("manifest.json")).toBe(recorded)

    expect(() => writeTables(first, "SELECT 2;\n")).toThrow("EEXIST")
    expect(read("tables/first.sql")).toBe("SELECT 1;\n")
    expect(read("manifest.json")).toBe(recorded)

    rmSync(first)
    writeTables(join(out, "tables/second.sql"), "SELECT 2;\n")
    expect(manifest().tables).toEqual({ "tables/second.sql": digest("SELECT 2;\n") })
  })

  test("写す先の外に書いた表のSQLは、ほかの用途のmanifest.jsonにも残さない", () => {
    copyContexts(join(out, "core"), [NOTIFICATION])
    const recorded = read("core/manifest.json")
    writeFileSync(join(out, "manifest.json"), '{"name":"other"}\n')

    expect(writeTables(join(out, "added.sql"), "SELECT 1;\n")).toBeNull()
    expect(existsSync(join(out, "added.sql"))).toBe(true)
    expect(read("manifest.json")).toBe('{"name":"other"}\n')
    expect(read("core/manifest.json")).toBe(recorded)
  })

  test("写しの一覧が壊れていれば、写す先の外とみなさずに止まり、JSONでないほかの用途のmanifest.jsonは飛ばす", () => {
    copyContexts(join(out, "core"), [NOTIFICATION])
    const recorded = read("core/manifest.json")
    for (const broken of [`<<<<<<< ours\n${recorded}`, recorded.replace('"files"', '"copied"')]) {
      writeFileSync(join(out, "core/manifest.json"), broken)
      expect(() => writeTables(join(out, "core/tables/first.sql"), "SELECT 1;\n")).toThrow(
        join(out, "core/manifest.json"),
      )
      expect(existsSync(join(out, "core/tables"))).toBe(false)
    }

    writeFileSync(join(out, "manifest.json"), "// comment\n{}\n")
    expect(writeTables(join(out, "added.sql"), "SELECT 1;\n")).toBeNull()
  })

  test("写した先で変わったファイルがあれば、残すものも消すものも挙げて、何も書かずに止まる", () => {
    copyContexts(out, [NOTIFICATION, "contexts/system/audit"])
    const before = read("manifest.json")
    const kept = `src/${NOTIFICATION}/domain/entities/notification-message.entity.ts`
    const dropped = "src/contexts/system/audit/domain/values/system-audit-event.value.ts"
    writeFileSync(join(out, kept), "edited\n")
    writeFileSync(join(out, dropped), "edited\n")

    expect(() => copyContexts(out, [NOTIFICATION])).toThrow(`${kept}\n${dropped}`)
    expect(read(kept)).toBe("edited\n")
    expect(read("manifest.json")).toBe(before)
  })

  test("一覧の無い出力先に違う中身の同じファイルがあれば止まる", () => {
    const file = `src/${NOTIFICATION}/domain/entities/notification-message.entity.ts`
    mkdirSync(dirname(join(out, file)), { recursive: true })
    writeFileSync(join(out, file), "older\n")

    expect(() => copyContexts(out, [NOTIFICATION])).toThrow(file)
    expect(sources()).toEqual([file])
  })

  test("入口が無いか、見つからなければ止まる", () => {
    expect(() => copyContexts(out, [])).toThrow("写す入口を指定してください")
    expect(() => copyContexts(out, ["contexts/system/notif"])).toThrow("contexts/system/notif")
  })
})

describe("表の取り出し", () => {
  let schema: DatabaseSync
  beforeAll(() => {
    schema = openFinalSchema()
  })
  afterAll(() => schema.close())

  const notification = [
    "system_notification_messages",
    "system_notification_deliveries",
    "system_notification_resource_scopes",
  ]
  /** 出したSQLを空のDBに流し、できた物を読む。 */
  const apply = (sql: string) => {
    using database = new DatabaseSync(":memory:")
    executeSql(database, sql, "extracted")
    return readSchemaObjects(database)
  }
  const attached = (tables: ReadonlyArray<string>) =>
    readSchemaObjects(schema).filter((object) => tables.includes(object.table))

  test("渡した表と、表に付く索引とtriggerだけを、最終の形のまま出す", () => {
    const objects = apply(extractTables(schema, notification, ["system_accounts"]))

    expect(objects).toEqual(attached(notification))
    expect(new Set(objects.map((object) => object.type))).toEqual(
      new Set(["table", "index", "trigger"]),
    )
  })

  test("足りない表は、別名と取り違えずに、つながる先まで全て挙げて止まる", () => {
    expect(() => extractTables(schema, notification)).toThrow(
      /渡してください\nsystem_accounts\nsystem_connectors\nsystem_principals$/,
    )

    let missing: string[] = []
    try {
      extractTables(schema, ["system_decision_tasks"])
    } catch (cause) {
      missing = String(cause).split("\n").slice(1)
    }
    expect(missing).toContain("system_human_attestations")
    expect(missing).toContain("system_connectors")
    // triggerの中の別名 `account` と同じ名前の、認証の表は要らない。
    expect(missing).not.toContain("account")

    const tables = ["system_decision_tasks", ...missing]
    expect(apply(extractTables(schema, tables))).toEqual(
      attached([...tables, "system_active_accounts"]),
    )
  })

  test("写す先に既にある表は、SQLに含めずに参照先として認める", () => {
    const accounts = ["system_accounts", "system_principals", "system_connectors"]
    const sql = extractTables(schema, notification, accounts)
    expect(sql).not.toContain("CREATE TABLE system_accounts")

    using database = new DatabaseSync(":memory:")
    executeSql(database, extractTables(schema, accounts), "existing")
    executeSql(database, sql, "added")
    expect(
      readSchemaObjects(database)
        .map((object) => object.name)
        .sort(),
    ).toEqual(
      attached([...notification, ...accounts, "system_active_accounts"])
        .map((object) => object.name)
        .sort(),
    )
  })

  test("写す先に既にあるviewは、元が読む表を求めずに参照先として認める", () => {
    const tables = ["system_decision_tasks", "system_human_attestations"]
    const missing = (existing: string[]) => {
      try {
        extractTables(schema, tables, existing)
        return []
      } catch (cause) {
        return String(cause).split("\n").slice(1)
      }
    }
    expect(missing([])).toContain("system_principals")

    const existing = ["system_accounts", "system_active_accounts"]
    expect(missing(existing)).toContain("system_cases")
    expect(missing(existing)).not.toContain("system_principals")
    expect(extractTables(schema, [...tables, ...missing(existing)], existing)).not.toContain(
      "CREATE VIEW system_active_accounts",
    )
  })

  test("写す先に既にあるviewは、そのviewが読む表を渡しても出さない", () => {
    const accounts = ["system_accounts", "system_principals", "system_connectors"]
    expect(apply(extractTables(schema, accounts, ["system_active_accounts"]))).toEqual(
      attached(accounts),
    )
  })

  test("渡した表を読むviewも出し、viewが読むほかの表も求める", () => {
    expect(() => extractTables(schema, ["project_records"])).toThrow("project_revisions")

    const tables = ["project_records", "project_revisions", "company_employees"]
    const existing = ["system_accounts", "system_group_members"]
    expect(apply(extractTables(schema, tables, existing))).toEqual(
      attached([...tables, "project_current"]),
    )
  })

  test("会社の表を持たない写す先は、グループの一員のviewを自分で作れば、ロールの表とviewだけを取り出せる", () => {
    const tables = ["system_role_bindings", "system_group_role_bindings", "system_iam_roles"]
    expect(() => extractTables(schema, tables, ["system_accounts"])).toThrow(
      /渡してください\ncompany_assignments\ncompany_employees\ncompany_unit_members\ncompany_units$/,
    )

    const existing = ["system_accounts", "system_group_members"]
    const sql = extractTables(schema, tables, existing)
    expect(apply(sql)).toEqual(attached([...tables, "system_account_role_bindings"]))

    using database = new DatabaseSync(":memory:")
    database.exec(`CREATE TABLE system_accounts (id TEXT PRIMARY KEY, closed_at INTEGER);
      CREATE TABLE group_people (group_name TEXT, person TEXT);
      CREATE VIEW system_group_members AS
        SELECT group_name AS group_id, person AS account_id FROM group_people;`)
    executeSql(database, sql, "added")
    database.exec(`INSERT INTO system_accounts (id) VALUES ('person');
      INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at)
        VALUES ('92ab97b6-273c-42c6-8b7e-895d366202c0', 'custom:example', 'custom', 'Example', 1, 1);
      INSERT INTO system_group_role_bindings (id, group_id, role_id, created_at)
        VALUES ('b73a3d9e-3d0a-4c9e-9a5c-6b1f2f0c8d11', 'group', '92ab97b6-273c-42c6-8b7e-895d366202c0', 1);
      INSERT INTO group_people VALUES ('group', 'person');`)
    expect(
      database.prepare("SELECT account_id, group_id FROM system_account_role_bindings").all(),
    ).toEqual([{ account_id: "person", group_id: "group" }])
  })

  test("写す先に既にあるviewは出さず、出すviewが読むviewは一緒に出す", () => {
    const bindings = ["system_role_bindings"]
    const views = ["system_group_members", "system_account_role_bindings"]
    expect(
      apply(extractTables(schema, bindings, ["system_accounts", "system_iam_roles", ...views])),
    ).toEqual(attached(bindings))

    const company = ["company_units", "company_employees", "company_assignments"]
    expect(
      extractTables(
        schema,
        ["system_group_role_bindings"],
        [...company, "company_unit_members", ...bindings, "system_iam_roles"],
      ).match(/(?<=CREATE VIEW )\w+/g),
    ).toEqual(views)
  })

  test("最終の形に無い名前とviewの名前は受け付けない", () => {
    expect(() => extractTables(schema, ["missing_table"])).toThrow("missing_table")
    expect(() => extractTables(schema, ["project_current"])).toThrow("project_current")
  })
})
