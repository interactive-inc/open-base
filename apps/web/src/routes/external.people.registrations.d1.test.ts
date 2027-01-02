import { sql } from "drizzle-orm"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { AccountHoldsEmailSql } from "@open-base/core/system/identity/interface/queries/account-holds-email-sql"
import { EmployeeHoldsEmailSql } from "@open-base/core/company/workforce/interface/queries/employee-holds-email-sql"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Json = Record<string, unknown>

const registrations = "people/registrations"
const mail = { kind: "email", id: "you@example.com" }
const crm = { kind: "crm-contact", id: "C-1" }

const registrationOf = (extra: Json = {}) => ({
  name: "Alex Example",
  links: [mail],
  reason: "Imported from the CRM",
  ...extra,
})

async function setup(permissions = ["person:read", "person:write"]) {
  const api = await employedApiFixture("/external/", "person", permissions)
  const send = async (path: string, body?: unknown, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, body: (await response.json()) as Json }
  }
  return { ...api, send }
}

test("人物の登録は変更の権限を求め、メールの外部リンクは小文字にそろえて照合する", async () => {
  const { db, send, grant, person } = await setup(["person:read"])
  expect((await send(registrations, registrationOf())).status).toBe(403)
  await grant("person:write").run()
  const key = crypto.randomUUID()
  const created = await send(
    registrations,
    registrationOf({ kana: "Arekkusu", links: [{ kind: "email", id: "You@Example.com" }] }),
    key,
  )
  expect(created).toMatchObject({ status: 200, body: { revision: 1, outcome: "created" } })
  const id = created.body.id as string
  expect(
    await send(registrations, registrationOf({ kana: "Arekkusu", links: [mail] }), key),
  ).toEqual(created)
  const found = await send("people?link_kind=email&link_id=YOU@example.com")
  expect(found.body).toMatchObject({
    data: [{ id, name: "Alex Example", kana: "Arekkusu", aliases: [], links: [mail] }],
  })
  const updated = await send(
    registrations,
    registrationOf({ name: "A. Example", kana: "Other", links: [mail, crm] }),
  )
  expect(updated.body).toEqual({ id, revision: 2, outcome: "updated" })
  expect((await send("people?search=a. example")).body).toMatchObject({ data: [{ id }] })
  expect((await send(registrations, registrationOf({ links: [crm] }))).body).toEqual({
    id,
    revision: 2,
    outcome: "unchanged",
  })
  const audits = await db
    .prepare(
      "SELECT coalesce(metadata_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE target_type='person' AND actor_account_id=?",
    )
    .bind(person.accountId)
    .all<{ detail: string }>()
  expect(audits.results.length).toBeGreaterThan(0)
  for (const row of audits.results) {
    expect(row.detail).not.toContain("example.com")
    expect(row.detail).not.toContain("Alex")
  }
})

test("点と下線で区切った種類の外部リンクで登録し、その種類で引ける", async () => {
  const { send } = await setup()
  const link = { kind: "crm.region_account", id: "A-1" }
  const created = await send(registrations, registrationOf({ links: [link] }))
  expect(created).toMatchObject({ status: 200, body: { outcome: "created" } })
  expect((await send(`people?link_kind=${link.kind}&link_id=${link.id}`)).body).toMatchObject({
    data: [{ id: created.body.id, links: [link] }],
  })
  // 種類の一部だけが同じ外部リンクは、別の外部リンクとして扱う。
  expect((await send(`people?link_kind=crm&link_id=${link.id}`)).body).toMatchObject({ data: [] })
  expect(
    (await send(registrations, registrationOf({ links: [{ kind: "crm..account", id: "A-1" }] })))
      .status,
  ).toBe(400)
})

test("版を足さなかった登録に使った冪等キーで、版を足すことを断る", async () => {
  const { send } = await setup()
  const created = await send(registrations, registrationOf())
  const key = crypto.randomUUID()
  expect((await send(registrations, registrationOf(), key)).body).toMatchObject({
    id: created.body.id,
    outcome: "unchanged",
  })
  const renamed = {
    id: created.body.id,
    expected_revision: 1,
    name: "Sam Example",
    kana: null,
    status: "active",
  }
  // 見つけた人物に版を足す要求も、別の人物を足す要求も、登録とは別の依頼なので断る。
  for (const command of [renamed, { ...renamed, id: crypto.randomUUID(), expected_revision: 0 }]) {
    expect(await send("people", command, key)).toMatchObject({
      status: 409,
      body: { error: "idempotency_key_reused" },
    })
  }
  expect((await send("people")).body).toMatchObject({
    data: [{ id: created.body.id, revision: 1 }],
  })
  // 断った後の登録の再送は、受付の結果を返す。
  expect((await send(registrations, registrationOf(), key)).body).toMatchObject({
    id: created.body.id,
    outcome: "unchanged",
  })
  expect((await send("people", renamed)).status).toBe(200)
})

test("同名でもメールが違えば別の人物として作り、別々の人物に付いた外部リンクでは選ばない", async () => {
  const { send } = await setup()
  const alex = await send(registrations, registrationOf())
  const namesake = await send(
    registrations,
    registrationOf({ links: [{ kind: "email", id: "other@example.com" }] }),
  )
  expect(namesake.body).toMatchObject({ outcome: "created" })
  expect(namesake.body.id).not.toBe(alex.body.id)
  const ambiguous = await send(
    registrations,
    registrationOf({ links: [mail, { kind: "email", id: "other@example.com" }] }),
  )
  expect(ambiguous).toMatchObject({ status: 409, body: { error: "person_ambiguous" } })
  expect(ambiguous.body.person_ids).toHaveLength(2)
  expect(ambiguous.body.person_ids).toEqual(
    expect.arrayContaining([alex.body.id, namesake.body.id]),
  )
  // 人物の訂正でも、別の人物の最新の版が持つ外部リンクは持てない。
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Sam Example",
    kana: null,
    links: [mail],
    status: "active",
    reason: "Exchanged cards",
  }
  expect(await send("people", record)).toMatchObject({
    status: 409,
    body: { error: "person_link_taken" },
  })
  expect((await send("people", { ...record, links: [crm] })).status).toBe(200)
})

test("在籍する従業員と閉じていないアカウントのメールアドレスは、社外の人物の登録にも訂正にも持たせない", async () => {
  const { db, send, fixture } = await setup()
  const count = async () =>
    (await db.prepare("SELECT count(*) AS n FROM person_revisions").first<number>("n")) ?? 0
  // 従業員のメールアドレスは大小を問わず拒否し、何も書かない。
  const staff = { kind: "email", id: "Member-2@Example.com" }
  expect(await send(registrations, registrationOf({ links: [staff] }))).toMatchObject({
    status: 409,
    body: { error: "person_internal_email" },
  })
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Sam Example",
    kana: null,
    links: [crm, staff],
    status: "active",
    reason: "Exchanged cards",
  }
  expect(await send("people", record)).toMatchObject({
    status: 409,
    body: { error: "person_internal_email" },
  })
  expect(await count()).toBe(0)
  // 従業員でないアカウントでも、取り消していない本人確認の連絡先なら拒否する。取り消した本人確認と閉じたアカウントは
  // 社内の人として扱わない。
  const account = async (email: string, revoked: boolean, closed: boolean) => {
    const accountId = crypto.randomUUID()
    const identityId = crypto.randomUUID()
    await db.batch([
      db
        .prepare(
          "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,100,100)",
        )
        .bind(accountId),
      db
        .prepare(
          "INSERT INTO system_identity_bindings(id,account_id,provider,subject,created_at,activated_at,revoked_at) VALUES (?,?,'oidc',?,100,100,?)",
        )
        .bind(identityId, accountId, `subject-${identityId}`, revoked ? 100 : null),
      db
        .prepare(
          "INSERT INTO system_identity_profiles(identity_id,email,email_verified,updated_at) VALUES (?,?,1,100)",
        )
        .bind(identityId, email),
    ])
    if (closed) {
      await db
        .prepare(
          "UPDATE system_accounts SET status = 'suspended', token_version = 1, closed_at = 200, updated_at = 200 WHERE id = ?",
        )
        .bind(accountId)
        .run()
    }
  }
  await account("Agent@example.com", false, false)
  await account("revoked@example.com", true, false)
  await account("closed@example.com", false, true)
  expect(
    await send(
      registrations,
      registrationOf({ links: [{ kind: "email", id: "agent@example.com" }] }),
    ),
  ).toMatchObject({ status: 409, body: { error: "person_internal_email" } })
  for (const id of ["revoked@example.com", "closed@example.com"]) {
    expect(
      (await send(registrations, registrationOf({ name: id, links: [{ kind: "email", id }] })))
        .status,
    ).toBe(200)
  }
  // 社外の人物へ後から足すときも拒否し、版を足さない。
  const outside = await send("people", { ...record, links: [crm] })
  expect(outside.status).toBe(200)
  expect(
    await send("people", { ...record, expected_revision: 1, links: [crm, staff] }),
  ).toMatchObject({ status: 409, body: { error: "person_internal_email" } })
  expect(
    await send(
      registrations,
      registrationOf({ links: [crm, { kind: "email", id: "agent@example.com" }] }),
    ),
  ).toMatchObject({ status: 409, body: { error: "person_internal_email" } })
  expect(await count()).toBe(3)
  // 閉じたアカウントと社外のメールアドレスは、社内の人のものとして扱わない。
  const internal = (emails: string[]) =>
    checkCondition(
      db,
      sql`(${new EmployeeHoldsEmailSql().execute({ businessDate: "2026-01-01", emails })} OR ${new AccountHoldsEmailSql().execute({ emails })})`,
    )
  expect(await internal(["agent@example.com"])).toBe(true)
  // 従業員のメールアドレスは、在籍する日にだけ社内の人のものとして扱う。
  const employed = async (date: string) => {
    const [result] = await db.batch<{ hit: number }>([
      toD1Statement(
        db,
        sql`SELECT ${new EmployeeHoldsEmailSql().execute({ businessDate: date, emails: ["member-2@example.com"] })} AS hit`,
      ),
    ])
    return result?.results[0]?.hit
  }
  expect(await employed(fixture.at.toISOString().slice(0, 10))).toBe(1)
  expect(await employed("2000-01-01")).toBe(0)
  expect(await internal(["you@example.com", "closed@example.com"])).toBe(false)

  const linked = { ...record, id: crypto.randomUUID(), links: [mail] }
  expect((await send("people", linked)).status).toBe(200)
  await account(mail.id, false, false)
  expect((await send("people", { ...linked, expected_revision: 1, links: [] })).status).toBe(200)
  expect((await send("people?link_kind=email&link_id=you@example.com")).body).toMatchObject({
    data: [],
  })
  expect((await send(`people?id=${linked.id}&history=true`)).body).toMatchObject({
    data: [
      { id: linked.id, revision: 2, links: [] },
      { id: linked.id, revision: 1, links: [mail] },
    ],
  })
})
