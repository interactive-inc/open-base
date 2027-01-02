import { sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { FileEntity } from "@open-base/core/knowledge/file/domain/entities/file.entity"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { ReadFileLinkTypes } from "@open-base/core/knowledge/file/interface/queries/read-file-link-types"
import { fileOf, nextOf } from "@open-base/core/knowledge/file/test/file.test-support"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Fields = ReturnType<typeof fileOf>
type Link = Fields["links"][number]

/** 案件を付けない試験なので、隠す案件は無い。限定した案件は入口の試験で確かめる。 */

const hiddenProjectIds = () => sql`SELECT NULL AS id WHERE 0`
const page = {
  history: false,
  offset: 0,
  limit: 50,
  visibleTypes: ["opportunity", "lead"],
  hiddenProjectIds,
}
const recordOf = (type: string): Link => ({ type, id: crypto.randomUUID() })

/** 全migrationを適用したローカルD1に、付ける人のアカウントを一つ置く。`issued` には、出した文と値が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: Array<{ query: string; values: unknown[] }> = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const connection = {
    prepare: (query: string) => {
      const statement = db.prepare(query)
      const bind = statement.bind.bind(statement)
      statement.bind = (...values: unknown[]) => {
        issued.push({ query, values })
        return bind(...values)
      }
      return statement
    },
    batch: db.batch.bind(db),
  }

  /** `minute` 分に操作する人の文脈。 */
  const at = (minute: number) => {
    const context = withRevisionAccess(createContext(connection), {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date(Date.UTC(2027, 3, 1, 0, minute)),
      disclose: async () => {},
      audit: () => [],
    })
    return { context, files: new FileRepository(context) }
  }

  /** 添付の紐付けを省いて、版をそのまま保存する。添付は入口の試験で確かめる。 */
  const save = async (fields: Fields, minute = 0) => {
    const file = new FileEntity({ version: new FileChangeValue(fields), isAttachmentAdded: false })
    expect(await at(minute).files.save(file, crypto.randomUUID(), hiddenProjectIds)).toEqual({
      id: fields.id,
      revision: fields.expected_revision + 1,
    })
    return fields
  }

  return { db, issued, accountId, at, save, ...at(0) }
}

test("記録に付いたファイルの最新の版を、新しく付けた順に、頁を分けて返す", async () => {
  const { files, save } = await setup()
  const deal = recordOf("opportunity")
  const first = await save(fileOf({ name: "First", links: [deal] }), 1)
  const second = await save(fileOf({ name: "Second", links: [recordOf("lead"), deal] }), 2)
  const third = await save(fileOf({ name: "Third", links: [deal] }), 3)
  await save(fileOf({ links: [{ ...deal, type: "lead" }] }), 4)
  await save(nextOf(first, { name: "First, corrected" }), 5)
  const namesOf = async (query: object) =>
    (await files.list({ ...page, link: deal, ...query })).map((file) => file.name)
  expect(await namesOf({})).toEqual(["Third", "Second", "First, corrected"])
  expect(await namesOf({ limit: 2 })).toEqual(["Third", "Second"])
  expect(await namesOf({ limit: 2, offset: 2 })).toEqual(["First, corrected"])
  expect(await files.list({ ...page, link: recordOf("opportunity") })).toEqual([])
  expect((await files.list({ ...page, link: deal, limit: 1 }))[0]).toMatchObject({
    id: third.id,
    revision: 1,
  })
  expect(second.links).toHaveLength(2)
})

test("同じ時刻に付けたファイルも、頁の間で抜けも重なりもしない", async () => {
  const { files, save } = await setup()
  const deal = recordOf("opportunity")
  const saved = await Promise.all(Array.from({ length: 5 }, () => save(fileOf({ links: [deal] }))))
  const seen: string[] = []
  for (const offset of [0, 2, 4]) {
    const rows = await files.list({ ...page, link: deal, offset, limit: 2 })
    seen.push(...rows.map((file) => file.id))
  }
  expect(seen).toEqual(
    saved
      .map((file) => file.id)
      .sort()
      .reverse(),
  )
})

test("一つのファイルは全ての版を新しい順に返し、付け先は見てよい種類だけを付けた順に返す", async () => {
  const { files, at, accountId, save } = await setup()
  const deal = recordOf("opportunity")
  const hidden = recordOf("screening")
  const lead = recordOf("lead")
  const file = await save(fileOf({ links: [deal, hidden] }))
  await save(nextOf(file, { name: "Second" }), 1)
  await at(2).files.link(file.id, new FileLinkValue(lead), hiddenProjectIds)
  const links = [
    { ...deal, linked_by_account_id: accountId, linked_at: "2027-04-01T00:00:00.000Z" },
    { ...lead, linked_by_account_id: accountId, linked_at: "2027-04-01T00:02:00.000Z" },
  ]
  expect(await files.list({ ...page, id: file.id, history: true })).toMatchObject([
    { revision: 2, name: "Second", links },
    { revision: 1, name: "Proposal", links },
  ])
  expect(await files.list({ ...page, id: file.id, visibleTypes: ["lead"] })).toMatchObject([
    { revision: 2, links: [links[1]] },
  ])
})

test("検索は読める記録が複数あっても重複せず、記録を指定したときは付けた順で絞ってから頁を切る", async () => {
  const { files, save } = await setup()
  const deal = recordOf("opportunity")
  const lead = recordOf("lead")
  const first = await save(fileOf({ links: [deal, lead], name: "検収", file_name: "check.pdf" }), 1)
  const other = await save(fileOf({ links: [lead], name: "検収" }), 2)
  const second = await save(fileOf({ links: [deal], file_name: "検収.pdf" }), 3)
  await save(fileOf({ links: [deal] }), 4)
  const hidden = recordOf("screening")
  const secret = await save(fileOf({ links: [hidden], name: "検収" }), 5)
  const query = { ...page, search: "検収" }
  const ids = (await files.list(query)).map((file) => file.id)
  expect(ids).toEqual([first.id, other.id, second.id].sort())
  expect(await files.list({ ...query, visibleTypes: [] })).toEqual([])
  expect(await files.list({ ...query, link: hidden })).toEqual([])
  expect(await files.list({ ...page, id: secret.id, history: true })).toEqual([])
  expect(await files.list({ ...query, link: deal, limit: 1 })).toMatchObject([{ id: second.id }])
  expect(await files.list({ ...query, link: deal, limit: 1, offset: 1 })).toMatchObject([
    { id: first.id },
  ])
})

test("同時に別々の付け先を外しても、最後の一つは残る", async () => {
  const { files, save } = await setup()
  const [first, second] = [recordOf("opportunity"), recordOf("lead")]
  const file = await save(fileOf({ links: [first, second] }))
  const answers = await Promise.all(
    [first, second].map((link) => files.unlink(file.id, new FileLinkValue(link))),
  )
  expect(answers.filter((answer) => answer instanceof Error)).toMatchObject([
    { code: "file_link_conflict" },
  ])
  expect(await files.links(file.id)).toHaveLength(1)
})

test("付いていない付け先は外さず、二度は付けず、消えたファイルには付けない", async () => {
  const { files, save } = await setup()
  const file = await save(fileOf({ links: [recordOf("opportunity"), recordOf("lead")] }))
  const conflict = { code: "file_link_conflict" }
  expect(await files.unlink(file.id, new FileLinkValue(recordOf("lead")))).toMatchObject(conflict)
  expect(
    await files.link(file.id, new FileLinkValue(file.links[0]!), hiddenProjectIds),
  ).toMatchObject(conflict)
  expect(
    await files.link(crypto.randomUUID(), new FileLinkValue(recordOf("lead")), hiddenProjectIds),
  ).toMatchObject(conflict)
  expect(await files.links(file.id)).toHaveLength(2)
})

test("消すと版も付け先も残らない。確かめていない種類の記録にも付いていれば消さない", async () => {
  const { db, context, files, save } = await setup()
  const file = await save(fileOf({ links: [recordOf("opportunity"), recordOf("lead")] }))
  const other = await save(fileOf({ links: [...file.links] }))
  await save(nextOf(file))
  const target = new RevisionToDelete({ id: file.id, expected_revision: 2 })
  expect(await files.delete(target, ["opportunity"], hiddenProjectIds)).toMatchObject({
    code: "reference_unavailable",
  })
  expect(await files.links(file.id)).toHaveLength(2)
  expect(
    await files.delete(
      new RevisionToDelete({ id: file.id, expected_revision: 1 }),
      ["opportunity", "lead"],
      hiddenProjectIds,
    ),
  ).toMatchObject({ code: "catalog_revision_conflict" })
  expect(await files.delete(target, ["opportunity", "lead"], hiddenProjectIds)).toEqual({
    id: file.id,
    deleted_revisions: 2,
  })
  expect(await files.links(file.id)).toEqual([])
  for (const table of ["file_revisions", "file_heads", "file_links"]) {
    const column = table === "file_links" ? "file_id" : "record_id"
    const left = await db.prepare(`SELECT DISTINCT ${column} AS id FROM ${table}`).all()
    expect(left.results).toEqual([{ id: other.id }])
  }
  const referenced = new IsReferencedByFiles(context)
  expect(await referenced.execute(file.links[0]!)).toBe(true)
  expect(await referenced.execute({ ...file.links[0]!, type: "lead" })).toBe(false)
  expect(
    await new ReadFileLinkTypes(context).execute({ hiddenProjectIds, fileId: file.id }),
  ).toEqual([])
  expect(
    [
      ...(await new ReadFileLinkTypes(context).execute({ hiddenProjectIds, fileId: other.id })),
    ].sort(),
  ).toEqual(["lead", "opportunity"])
})

test("ファイルの多い記録でも、並べ直さずに索引で一頁だけを読む", async () => {
  const { db, issued, accountId, context, files } = await setup()
  const deal = recordOf("opportunity")
  // 一つの商談に2000件、ほかの商談に2000件のファイルを置く。
  const numbered = `WITH RECURSIVE number(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM number WHERE n < 4000),
    file AS (SELECT n, printf('%08x-0000-4000-8000-000000000000', n) AS id FROM number)`
  await db
    .prepare(
      `${numbered} INSERT INTO file_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
       SELECT id, 1, ?1, 'request', id, '2027-04-01T00:00:00.000Z',
         json_object('id', id, 'expected_revision', 0, 'name', 'File ' || n, 'folder', '営業/配付') FROM file`,
    )
    .bind(accountId)
    .run()
  await db
    .prepare(
      `${numbered} INSERT INTO file_links(type,record_id,file_id,linked_by_account_id,linked_at)
       SELECT 'opportunity', CASE WHEN n <= 2000 THEN ?1 ELSE id END, id, ?2, printf('2027-04-01T00:00:%08d', n) FROM file`,
    )
    .bind(deal.id, accountId)
    .run()

  /** 出した文を全て流し直し、読み方と、読んだ行の数と、最初の文が返した行の数を返す。 */
  const measure = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    const statements = issued.map(({ query, values }) => ({
      result: db.prepare(query).bind(...values),
      plan: db.prepare(`EXPLAIN QUERY PLAN ${query}`).bind(...values),
    }))
    const plans = await Promise.all(statements.map(({ plan }) => plan.all<{ detail: string }>()))
    const results = await Promise.all(statements.map(({ result }) => result.all()))
    return {
      plan: plans.flatMap((plan) => plan.results.map((row) => row.detail)).join("\n"),
      read: results.reduce((total, result) => total + result.meta.rows_read, 0),
      rows: results[0]?.results.length,
    }
  }

  const list = await measure(() => files.list({ ...page, link: deal, limit: 20, offset: 1000 }))
  expect(list.rows).toBe(20)
  expect(list.plan).toContain("file_links_recent")
  expect(list.plan).not.toMatch(/SCAN (current|file_heads|file_revisions|file_links)/)
  // 頁の前を読み飛ばす1000行と、一頁分の版、最新の版の番号、付けた時刻、付け先だけを読む。
  expect(list.read).toBeLessThan(1500)

  const search = await measure(() => files.list({ ...page, search: "file", limit: 20 }))
  const linked = await measure(() => files.list({ ...page, link: deal, search: "file", limit: 20 }))
  expect(linked.plan).toContain("file_links_recent")
  for (const result of [search, linked]) {
    expect(result.rows).toBe(20)
    expect(result.plan).toContain("file_links_file")
    expect(result.plan).not.toMatch(/SCAN (current|file_revisions|file_links)/)
    // 一頁がそろった後は、残りの版を調べない。
    expect(result.read).toBeLessThan(500)
  }

  const folder = await measure(() => files.list({ ...page, folder: "営業/見積", limit: 20 }))
  expect(folder.plan).toContain("file_revisions_folder")
  expect(folder.read).toBeLessThan(100)
  const full = await measure(() => files.list({ ...page, folder: "営業/配付", limit: 20 }))
  expect(full.rows).toBe(20)
  expect(full.read).toBeLessThan(500)
  expect(list.plan).toContain("file_revisions_restricted")

  const missing = await measure(() => files.list({ ...page, search: "missing", limit: 20 }))
  expect(missing.rows).toBe(0)
  // 一致しないときは4,000件の最新の版まで調べるが、付け先を全件読まない。
  expect(missing.read).toBeLessThan(8100)

  const types = await measure(() =>
    new ReadFileLinkTypes(context).execute({ hiddenProjectIds, fileId: crypto.randomUUID() }),
  )
  expect(types.plan).toContain("file_links_file")

  const referenced = await measure(() => new IsReferencedByFiles(context).execute(deal))
  expect(referenced.plan).toMatch(/SEARCH file_links USING .*\(type=\? AND record_id=\?\)/)
  expect(referenced.read).toBeLessThan(5)
})
