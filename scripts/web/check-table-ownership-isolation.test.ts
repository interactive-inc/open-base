import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { inspectSchemaReferences } from "./check-table-ownership-isolation"

const owners = new Map([
  ["orders", "sales/order"],
  ["projects", "delivery/project"],
  ["current_projects", "delivery/project"],
  ["employees", "company/revision"],
])

test("別の業務の表とビューは、発火条件を満たす行がなくても検出する", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE orders (id INTEGER, version INTEGER);
    CREATE TABLE projects (id INTEGER);
    CREATE VIEW current_projects AS SELECT * FROM projects;
    CREATE TRIGGER validate_insert BEFORE INSERT ON orders
      WHEN NEW.version = 1 AND EXISTS (SELECT 1 FROM current_projects WHERE id = NEW.id)
      BEGIN SELECT RAISE(ABORT, 'reserved'); END;
    CREATE TRIGGER validate_update BEFORE UPDATE OF version ON orders
      BEGIN SELECT count(*) FROM projects; END;
    CREATE TRIGGER remove_project AFTER DELETE ON orders
      BEGIN DELETE FROM projects WHERE id = OLD.id; END;`)

  const violations = inspectSchemaReferences(database, owners).join("\n")
  expect(violations).toContain("validate_insert READ current_projects")
  expect(violations).toContain("validate_update READ projects")
  expect(violations).toContain("remove_project DELETE projects")
})

test("ビューの共通表式で生じる逆依存と、参照だけ許す会社の表への書き込みを区別する", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE orders (id INTEGER);
    CREATE TABLE employees (id INTEGER);
    CREATE VIEW current_projects AS WITH refs AS (SELECT id FROM orders) SELECT * FROM refs;
    CREATE TRIGGER audit_order AFTER INSERT ON orders
      BEGIN SELECT id FROM employees; UPDATE employees SET id = 1; END;`)

  const violations = inspectSchemaReferences(database, owners)
  expect(violations).toHaveLength(2)
  expect(violations.join("\n")).toContain("READ orders")
  expect(violations.join("\n")).toContain("audit_order UPDATE employees.id")
})

test("割当を守る参照だけを許し、参照先を欠く構成や守りを外した変更を検出する", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE order_catalog_revisions (id INTEGER);
    CREATE TABLE contract_catalog_revisions (id INTEGER);
    CREATE TRIGGER order_contract_limit BEFORE INSERT ON order_catalog_revisions
      BEGIN SELECT id FROM contract_catalog_revisions; END;
    CREATE TABLE project_revisions (id INTEGER);
    CREATE TRIGGER project_order_confirmed BEFORE INSERT ON project_revisions
      BEGIN SELECT id FROM order_catalog_revisions; END;
    CREATE VIEW project_current AS SELECT * FROM project_revisions;
    CREATE TRIGGER order_not_allocated BEFORE INSERT ON order_catalog_revisions
      BEGIN SELECT id FROM project_current; END;`)
  const tables = new Map([
    ["order_catalog_revisions", "sales/order"],
    ["contract_catalog_revisions", "contract/contract"],
    ["project_revisions", "delivery/project"],
    ["project_current", "delivery/project"],
  ])
  expect(inspectSchemaReferences(database, tables)).toEqual([])

  database.exec("DROP VIEW project_current")
  expect(inspectSchemaReferences(database, tables).join("\n")).toContain(
    "no such table: main.project_current",
  )

  database.exec("DROP TRIGGER order_not_allocated")
  expect(inspectSchemaReferences(database, tables).join("\n")).toContain(
    "order_not_allocated READ project_current",
  )
})

test("証拠の提出は添付を結ぶ二列だけを更新できる", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE task_revisions (id INTEGER);
    CREATE TABLE system_attachments (status TEXT, linked_at INTEGER, erased_at INTEGER);
    CREATE TRIGGER task_submit_evidence AFTER INSERT ON task_revisions
      BEGIN UPDATE system_attachments SET status = 'linked', linked_at = 1, erased_at = 2; END;`)
  const tables = new Map([
    ["task_revisions", "work/task"],
    ["system_attachments", "attachment/attachment"],
  ])
  const violations = inspectSchemaReferences(database, tables)
  expect(violations).toHaveLength(1)
  expect(violations[0]).toContain("task_submit_evidence UPDATE system_attachments.erased_at")
})

test("所属を読む許可は別のビューや会社の別の表には及ばない", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE company_units (id INTEGER);
    CREATE TABLE personal (id INTEGER);
    CREATE VIEW system_group_members AS SELECT id FROM company_units UNION SELECT id FROM personal;
    CREATE VIEW system_account_role_bindings AS SELECT id FROM system_group_members UNION SELECT id FROM company_units;`)
  const tables = new Map([
    ["company_units", "company/revision"],
    ["personal", "company/revision"],
    ["system_group_members", "access/authorization"],
    ["system_account_role_bindings", "access/authorization"],
  ])
  const violations = inspectSchemaReferences(database, tables)
  expect(violations).toHaveLength(2)
  expect(violations.join("\n")).toContain("system_group_members READ personal")
  expect(violations.join("\n")).toContain("system_account_role_bindings READ company_units")
})

test("更新する列の名前を誤って検査できないトリガーを見逃さない", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE orders (id INTEGER);
    CREATE TRIGGER version_check BEFORE UPDATE OF missing_column ON orders BEGIN SELECT 1; END;`)
  expect(inspectSchemaReferences(database, owners).join("\n")).toContain("version_check")
})

test("トリガーの共通表式が別の業務のビュー名を隠しても、そのビューからの参照にしない", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE orders (id INTEGER);
    CREATE TABLE projects (id INTEGER);
    CREATE VIEW current_projects AS SELECT * FROM projects;
    CREATE TRIGGER validate_order BEFORE INSERT ON orders BEGIN
      WITH current_projects AS (SELECT id FROM projects)
      SELECT * FROM current_projects;
    END;`)
  expect(inspectSchemaReferences(database, owners).join("\n")).toContain(
    "validate_order の共通表式 current_projects",
  )
})

test("引用した二つ目の共通表式でも名前の衝突を検出し、コメントや文字列は除く", () => {
  using database = new DatabaseSync(":memory:")
  database.exec(`
    CREATE TABLE orders (id INTEGER);
    CREATE VIEW current_projects AS SELECT 1 AS id;
    CREATE TRIGGER validate_order BEFORE INSERT ON orders BEGIN
      SELECT 'WITH current_projects AS (SELECT id FROM orders)';
      /* WITH current_projects AS (SELECT id FROM orders) */
      SELECT 1;
    END;`)
  expect(inspectSchemaReferences(database, owners)).toEqual([])
  database.exec(`
    CREATE TRIGGER audit_order AFTER INSERT ON orders BEGIN
      WITH RECURSIVE first AS (SELECT 1), /* 名前 */ "VALIDATE_ORDER"(id) AS NOT MATERIALIZED
      (SELECT * FROM first) SELECT * FROM validate_order;
    END;`)
  expect(inspectSchemaReferences(database, owners).join("\n")).toContain(
    "audit_order の共通表式 validate_order",
  )
  database.exec("CREATE TRIGGER current_projects AFTER DELETE ON orders BEGIN SELECT 1; END;")
  expect(inspectSchemaReferences(database, owners).join("\n")).toContain(
    "ビューとトリガーが同名です current_projects",
  )
})
