import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadCommandsBeyondEmployee } from "@open-base/core/company/revision/interface/queries/read-commands-beyond-employee"
import { expect, test } from "vitest"

const organizationId = "01900000-0000-7000-8000-0000000000aa"

/** 従業員 `people` 人分の、人物と従業員の版を4つずつ持つ会社。人ごとと版ごとに、別の操作で記録する。 */
async function ledgerOf(people: number) {
  const database = await createLocalD1Database()
  // 版を直接置くので、組織と改訂表の参照整合の trigger だけを外す。索引は変えない。
  const triggers = await database
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'trigger'
       AND tbl_name IN ('company_organizations', 'company_resource_revisions')`,
    )
    .all<{ name: string }>()
  await database.batch([
    ...triggers.results.map((trigger) => database.prepare(`DROP TRIGGER "${trigger.name}"`)),
    database.prepare(
      `INSERT INTO company_organizations (id, revision, created_at, updated_at)
       VALUES ('${organizationId}', 100000, 0, 0)`,
    ),
    database.prepare(
      `WITH RECURSIVE sequence (n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM sequence WHERE n + 1 < ${people * 4})
       INSERT INTO company_resource_revisions
         (organization_id, resource_type, resource_id, revision, organization_revision, state,
          effective_from, attributes_json, command_id, actor_account_id, reason, recorded_at)
       SELECT '${organizationId}', type.value, type.value || ':' || (n / 4), n % 4 + 1, n + 1, 'active',
         '2026-01-01', json_object('personId', 'person:' || (n / 4)), 'command:' || n, 'actor', 'test', 0
       FROM sequence CROSS JOIN json_each('["person","employee"]') type`,
    ),
  ])

  const rowsRead: number[] = []
  const counted = new Proxy(database, {
    get: (target, name) =>
      name === "prepare"
        ? (query: string) => ({
            bind: (...values: unknown[]) => ({
              all: async () => {
                const result = await target
                  .prepare(query)
                  .bind(...values)
                  .all()
                rowsRead.push(result.meta.rows_read)
                return result
              },
            }),
          })
        : Reflect.get(target, name),
  })
  const query = new ReadCommandsBeyondEmployee(createContext(counted))
  return { query, rowsRead }
}

test("本人の人物と従業員の版だけの操作を除き、ほかの人を含む操作を返す", async () => {
  const { query } = await ledgerOf(3)
  const commandIds = ["command:0", "command:3", "command:4", "command:11", "command:none"]
  const read = async (employeeId: string | null) =>
    [...(await query.execute({ organizationId, commandIds, employeeId }))].sort()

  expect(await read("employee:0")).toEqual(["command:11", "command:4"])
  expect(await read("employee:1")).toEqual(["command:0", "command:11", "command:3"])
  expect(await read(null)).toEqual(["command:0", "command:11", "command:3", "command:4"])
})

test("読む行の数は、渡した操作の数で決まり、会社の版の数で増えない", async () => {
  const commandIds = Array.from({ length: 25 }, (_, index) => `command:${index}`)
  const read = async (people: number) => {
    const { query, rowsRead } = await ledgerOf(people)
    await query.execute({ organizationId, commandIds, employeeId: "employee:0" })
    return rowsRead[0]!
  }
  const small = await read(20)
  const large = await read(500)

  expect(small).toBeLessThan(1000)
  expect(large).toBeLessThan(small * 1.5)
})
