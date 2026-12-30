import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ScreeningEntity } from "@open-base/core/external/screening/domain/entities/screening.entity"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"
import { IsPartyCleared } from "@open-base/core/external/screening/interface/queries/is-party-cleared"
import { IsPartyReferencedByScreenings } from "@open-base/core/external/screening/interface/queries/is-party-referenced-by-screenings"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"

type Fields = Parameters<typeof screeningOf>[0]

const page = { history: false, offset: 0, limit: 50 }

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const contextAt = (now: string) =>
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          issued.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId,
        requestId: crypto.randomUUID(),
        now: new Date(now),
        disclose: async () => {},
        audit: () => [],
      },
    )

  const context = contextAt("2027-04-01T00:00:00.000Z")

  /** 状態の移り変わりを確かめずに、版を一つ保存する。 */
  const save = async (extra: Fields, at?: string) => {
    const screening = screeningOf(extra)
    expect(
      await new ScreeningRepository(at ? contextAt(at) : context).save(
        new ScreeningEntity({ version: new ScreeningChangeValue(screening) }),
        crypto.randomUUID(),
      ),
    ).toMatchObject({ id: screening.id })
    return screening
  }

  const isCleared = (subject: ReturnType<typeof screeningOf>["subject"], on: string) =>
    new IsPartyCleared(context).execute({ type: subject.type, id: subject.id, on })

  return { db, issued, context, screenings: new ScreeningRepository(context), save, isCleared }
}

test("相手の組織か人物と、最新の版の状態で絞る", async () => {
  const { screenings, save } = await setup()
  const id = crypto.randomUUID()
  const organization = await save({ subject: { type: "organization", id } })
  const person = await save({ subject: { type: "person", id } })
  await save({ ...person, ...cleared, expected_revision: 1 })
  const idsOf = async (query: Partial<Parameters<typeof screenings.list>[0]>) =>
    (await screenings.list({ ...page, ...query })).map((screening) => screening.id)
  expect(await idsOf({ organization_id: id })).toEqual([organization.id])
  expect(await idsOf({ person_id: id })).toEqual([person.id])
  expect(await idsOf({ status: "requested" })).toEqual([organization.id])
  expect(await idsOf({ status: "completed" })).toEqual([person.id])
  expect(await idsOf({ person_id: id, status: "cancelled" })).toEqual([])
  expect(await screenings.list({ ...page, id: person.id, history: true })).toMatchObject([
    { revision: 2, status: "completed", result: "clear" },
    { revision: 1, status: "requested", result: null },
  ])
})

test("結果を待つ別の依頼は、相手が同じものだけを数える", async () => {
  const { screenings, save } = await setup()
  const request = await save({})
  const hasPending = (extra: Fields) =>
    screenings.hasPending(
      new ScreeningChangeValue({ ...request, id: crypto.randomUUID(), ...extra }),
    )
  expect(await hasPending({})).toBe(true)
  expect(await hasPending({ id: request.id })).toBe(false)
  expect(await hasPending({ subject: { type: "person", id: request.subject.id } })).toBe(false)
  expect(await hasPending({ subject: { type: "organization", id: crypto.randomUUID() } })).toBe(
    false,
  )
  await save({ ...request, ...cleared, expected_revision: 1 })
  expect(await hasPending({})).toBe(false)
})

test("確認が済んでいるのは、その日までに確認した一番新しい結果に懸念が無く、期限の中にある相手だけ", async () => {
  const { save, isCleared } = await setup()
  const subject = { type: "organization", id: crypto.randomUUID() } as const
  expect(await isCleared(subject, "2027-04-01")).toBe(false)
  await save({ subject })
  expect(await isCleared(subject, "2027-04-01")).toBe(false)

  await save({ subject, ...cleared })
  for (const [on, expected] of [
    ["2027-03-31", false],
    ["2027-04-01", true],
    ["2028-03-31", true],
    ["2028-04-01", false],
  ] as const) {
    expect(await isCleared(subject, on)).toBe(expected)
  }
  // 種類の違う相手と、ほかの相手の結果は数えない。
  expect(await isCleared({ type: "person", id: subject.id }, "2027-04-01")).toBe(false)
  expect(await isCleared({ type: "organization", id: crypto.randomUUID() }, "2027-04-01")).toBe(
    false,
  )

  // 後から懸念が見つかれば、その期限が切れても、まだ期限の中にある前の結果には戻らない。
  const concern = await save({
    subject,
    ...cleared,
    result: "concern",
    checked_on: "2027-06-01",
    valid_until: "2027-06-30",
  })
  expect(await isCleared(subject, "2027-05-31")).toBe(true)
  expect(await isCleared(subject, "2027-06-01")).toBe(false)
  expect(await isCleared(subject, "2027-07-01")).toBe(false)

  // 直した後の結果だけを見る。期限を決めていない結果は切れない。
  await save({ ...concern, result: "clear", valid_until: null, expected_revision: 1 })
  expect(await isCleared(subject, "2099-01-01")).toBe(true)
})

test("同じ日の結果が食い違えば、どの順に記録しても、懸念の無い方を後から直しても、済んだことにしない", async () => {
  const { save, isCleared } = await setup()
  for (const [first, second] of [
    ["clear", "concern"],
    ["concern", "clear"],
  ] as const) {
    const subject = { type: "person", id: crypto.randomUUID() } as const
    const ids = { clear: crypto.randomUUID(), concern: crypto.randomUUID() }
    await save({ ...cleared, id: ids[first], subject, result: first }, "2027-04-01T01:00:00.000Z")
    await save({ ...cleared, id: ids[second], subject, result: second }, "2027-04-01T02:00:00.000Z")
    expect(await isCleared(subject, "2027-04-01")).toBe(false)

    await save(
      { ...cleared, id: ids.clear, subject, note: "Typo", expected_revision: 1 },
      "2027-04-02T00:00:00.000Z",
    )
    expect(await isCleared(subject, "2027-04-02")).toBe(false)

    // 誤っていた懸念を取り消せば、残った結果で答える。
    await save({ id: ids.concern, subject, status: "cancelled", expected_revision: 1 })
    expect(await isCleared(subject, "2027-04-02")).toBe(true)
  }
})

test("結果を一度でも付けた記録は、取り消した後も、直に消そうとしても残る", async () => {
  const { db, screenings, save } = await setup()
  const request = await save({})
  expect(await screenings.hasResult(request.id)).toBe(false)
  await save({ ...request, ...cleared, expected_revision: 1 })
  await save({ ...request, status: "cancelled", expected_revision: 2 })
  expect(await screenings.hasResult(request.id)).toBe(true)
  expect(
    await screenings.delete(new RevisionToDelete({ id: request.id, expected_revision: 3 })),
  ).toMatchObject({ code: "catalog_record_referenced" })
  await expect(
    db.prepare("DELETE FROM screening_revisions WHERE revision=1").run(),
  ).rejects.toThrow(/catalog_revision_retained/)
})

test("一覧の行ごとに相手の種類と識別子を照合し、調査の結果を一度に読む", async () => {
  const { context, save, issued } = await setup()
  const id = crypto.randomUUID()
  await save({ subject: { type: "organization", id }, ...cleared })
  issued.length = 0
  const clearedOn = IsPartyCleared.condition({
    id: sql`current.id`,
    type: sql`current.kind`,
    on: "2027-04-01",
  })
  const rows = await toD1Statement(
    context.env.DB,
    sql`
    WITH current(id, kind) AS (VALUES (${id}, 'organization'), (${id}, 'person'), (${crypto.randomUUID()}, 'organization'))
    SELECT ${clearedOn} AS ok FROM current ORDER BY ok DESC`,
  ).all()
  expect(rows.results).toEqual([{ ok: 1 }, { ok: 0 }, { ok: 0 }])
  expect(issued).toHaveLength(1)
})

test("相手の確認は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, screenings, save, isCleared } = await setup()
  const screening = await save({})
  issued.length = 0
  await screenings.list({ ...page, organization_id: screening.subject.id, status: "requested" })
  await screenings.list({ ...page, person_id: screening.subject.id })
  await screenings.hasPending(new ScreeningChangeValue(screening))
  await isCleared(screening.subject, "2027-04-01")
  expect(
    await new IsPartyReferencedByScreenings(context).execute({
      type: screening.subject.type,
      id: screening.subject.id,
    }),
  ).toBe(true)
  expect(issued).toHaveLength(5)

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => screening.subject.id))
      .all<{ detail: string }>()
    const details = plan.results.map((row) => row.detail).join("\n")
    expect(details).toContain("USING INDEX screening_subject")
    expect(details).not.toMatch(/SCAN (current|party_screening|screening_revisions)/)
  }
})
