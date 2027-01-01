import { expect, test } from "vitest"
import {
  cancelledAfter,
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/commerce/signature/test/signature.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const root = "commerce/signatures"
const features =
  "affiliation,contact,contract,counterparty,opportunity,organization,person,purchase,quotation,signature"

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number }

/** 試験で使う送付と締結の日（2027-04-01〜03）より後の時刻。先の日付は断られる。 */
const afterSigning = "2027-04-10T00:00:00Z"

/** 隣の業務の表に、その入口を通さずに置く版の中身。表の CHECK を満たす項目だけを持つ。 */
const neighbours = {
  quotation: ["quotation_catalog_revisions", {}],
  contract: [
    "contract_catalog_revisions",
    { status: "draft", change: { type: "drafted" }, owner_employee_id: null },
  ],
  purchase: ["purchase_catalog_revisions", { status: "requested", change: { type: "requested" } }],
  contact: [
    "contact_revisions",
    {
      owner: { type: "person", person_id: crypto.randomUUID() },
      channel: { type: "email", address: "you@example.com" },
    },
  ],
} as const

async function setup(permissions: string[] = []) {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    features,
    ["signature:read", "signature:write", ...permissions],
    1,
    storage.env,
  )
  const { db, person, fixture } = api
  const call = (
    path: string,
    body?: Json,
    options: { key?: string; features?: string; now?: string; as?: typeof person } = {},
  ) =>
    api.call(
      path,
      body,
      options.key,
      options.features,
      undefined,
      options.as,
      options.now ?? afterSigning,
    )
  const save = async (body: Json, options?: Parameters<typeof call>[2]) => {
    const response = await call(root, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "") => {
    const response = await call(`${root}?${query}`)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }
  const upload = async (role: "original" | "signed", content: string, owner = person) => ({
    role,
    ...(await storage.store(db, {
      ownerAccountId: owner.accountId,
      name: `${role}.pdf`,
      content,
      at: fixture.at,
    })),
  })
  const append = async (type: keyof typeof neighbours, id = crypto.randomUUID(), revision = 1) => {
    await db
      .prepare(
        `INSERT INTO ${neighbours[type][0]}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, ...neighbours[type][1] }),
      )
      .run()
    return { id, revision }
  }
  const register = async (path: string, body: Json) => {
    const id = crypto.randomUUID()
    const response = await call(path, { id, expected_revision: 0, ...body })
    expect(response.status, await response.clone().text()).toBe(200)
    return { id, revision: 1 }
  }
  const registerOpportunity = async () =>
    register("commerce/opportunities", {
      name: "Example",
      customer_id: null,
      stage_id: (await registerOpportunityStage(api.call)).id,
      close_on: null,
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
    })
  const remove = (path: string) => deleteRecord(api.call, path, 1)
  return { ...api, call, save, list, upload, append, register, registerOpportunity, remove }
}

const refused = (status: number, error: string) => ({ status, error })

test("準備、送付、締結、返ってきた原本の追加を順に記録し、前の版と理由を履歴に残す", async () => {
  const { save, list, upload, append } = await setup(["contract:read"])
  const contract = await append("contract")
  const draft = await upload("original", "%PDF-1.7 draft")
  const original = await upload("original", "%PDF-1.7 agreement")
  const first = signatureOf({ documents: [draft] })
  expect(await save(first)).toEqual({ status: 200, id: first.id, revision: 1 })
  const prepared = {
    ...first,
    expected_revision: 1,
    subject: { type: "contract" as const, ...contract },
    documents: [original],
    reason: "Replaced the file",
  }
  expect(await save(prepared)).toMatchObject({ status: 200, revision: 2 })
  const sent = sentAfter(prepared)
  expect(await save(sent)).toMatchObject({ status: 200, revision: 3 })
  expect((await list("status=sent")).map((row) => row.id)).toEqual([first.id])
  const completed = completedAfter(sent)
  expect(await save(completed)).toMatchObject({ status: 200, revision: 4 })
  const signed = await upload("signed", "%PDF-1.7 agreement with signatures")
  const filed = {
    ...completed,
    expected_revision: 4,
    documents: [original, signed],
    reason: "Returned file",
  }
  expect(await save(filed)).toMatchObject({ status: 200, revision: 5 })

  for (const query of [
    "status=completed",
    `subject_id=${contract.id}`,
    `external_document_id=doc-${first.id}`,
    "search=kim",
  ]) {
    expect(await list(query)).toMatchObject([{ id: first.id, revision: 5 }])
  }
  expect(await list("status=sent")).toEqual([])
  expect(await list(`id=${first.id}&history=true`)).toMatchObject([
    { revision: 5, status: "completed", reason: "Returned file", documents: [original, signed] },
    {
      revision: 4,
      completed_on: "2027-04-03",
      signers: [
        { name: "Alex Example", signed_on: "2027-04-02" },
        { name: "Kim Example", signed_on: "2027-04-03" },
      ],
    },
    { revision: 3, sent_on: "2027-04-01", completed_on: null },
    { revision: 2, status: "prepared", subject: { ...contract }, reason: "Replaced the file" },
    { revision: 1, status: "prepared", subject: null, documents: [draft] },
  ])
})

test("二重の送信、順番が入れ替わって届いた結果、二度届いた結果を断り、先の版を変えない", async () => {
  const { save, list } = await setup()
  const prepared = signatureOf()
  const sent = sentAfter(prepared)
  expect(await save(prepared)).toMatchObject({ status: 200 })
  // 送ったことを記録する前に、締結が届いた。
  expect(await save({ ...completedAfter(sent), expected_revision: 1 })).toMatchObject(
    refused(409, "signature_not_sent"),
  )

  // 同じ準備から同時に二度送っても、一つだけを送ったと記録する。
  const rivals = await Promise.all(
    ["doc-1", "doc-2"].map((id) =>
      save({ ...sent, external_document: { service: "Signing service", id } }),
    ),
  )
  expect(rivals.map((rival) => rival.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(rivals.find((rival) => rival.status === 409)).toMatchObject({
    error: "signature_revision_conflict",
  })
  const [current] = await list(`id=${prepared.id}`)
  const recorded = {
    ...sent,
    external_document: current?.external_document as typeof sent.external_document,
  }
  expect(await save({ ...recorded, expected_revision: 2 })).toMatchObject(
    refused(409, "signature_already_sent"),
  )

  // 同じ締結が同時に二度届いた。
  const completed = completedAfter(recorded)
  const key = crypto.randomUUID()
  const results = await Promise.all([save(completed, { key }), save(completed)])
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  // 今の版を読み直して送っても、もう済んでいることが分かる。
  for (const late of [completed, cancelledAfter(recorded), recorded]) {
    expect(await save({ ...late, expected_revision: 3 })).toMatchObject(
      refused(409, "signature_completed"),
    )
  }
  expect(await list(`id=${prepared.id}`)).toMatchObject([
    { revision: 3, status: "completed", completed_on: "2027-04-03" },
  ])

  // 取り消した後に、締結が届いた。
  const stopped = signatureOf()
  const stoppedSent = sentAfter(stopped)
  for (const version of [stopped, stoppedSent, cancelledAfter(stoppedSent)]) {
    expect(await save(version)).toMatchObject({ status: 200 })
  }
  expect(await save({ ...completedAfter(stoppedSent), expected_revision: 3 })).toMatchObject(
    refused(409, "signature_cancelled"),
  )
})

test("同じ冪等キーの再送は同じ版を返し、内容が違えば断る", async () => {
  const { save, upload, list } = await setup()
  const signature = signatureOf({ documents: [await upload("original", "%PDF-1.7 agreement")] })
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save(signature, { key })).toEqual({
      status: 200,
      id: signature.id,
      revision: 1,
    })
  }
  expect(await save({ ...signature, name: "Other" }, { key })).toMatchObject(
    refused(409, "idempotency_key_reused"),
  )
  expect(await save(signature, { key: "not-a-uuid" })).toMatchObject({ status: 400 })
  expect(await list(`id=${signature.id}&history=true`)).toHaveLength(1)
})

test("送った後は原本と宛先を差し替えられず、締結の後は返ってきた原本を足すだけにする", async () => {
  const { save, upload, list } = await setup()
  const original = await upload("original", "%PDF-1.7 agreement")
  const other = await upload("original", "%PDF-1.7 other terms")
  const signed = await upload("signed", "%PDF-1.7 signed")
  const prepared = signatureOf({ documents: [original] })
  const sent = sentAfter(prepared)
  const completed = completedAfter(sent)
  const filed = { ...completed, expected_revision: 3, documents: [original, signed] }
  const fixed = refused(409, "signature_content_fixed")
  for (const version of [prepared, sent, completed, filed]) {
    if (version !== prepared) {
      for (const documents of [
        [other],
        [original, other],
        [...(version === filed ? [signed] : []), other],
      ]) {
        expect(await save({ ...version, documents })).toMatchObject(fixed)
      }
      expect(
        await save({ ...version, signers: [{ ...version.signers[0]!, name: "Sam Example" }] }),
      ).toMatchObject(fixed)
    }
    expect(await save(version)).toMatchObject({ status: 200 })
  }
  // 同じ結果が二度届き、返ってきた原本を預け直しても、二つ目は足さない。
  const again = await upload("signed", "%PDF-1.7 signed")
  expect(
    await save({ ...filed, expected_revision: 4, documents: [original, signed, again] }),
  ).toMatchObject(refused(409, "signature_document_repeated"))
  expect(await list(`id=${prepared.id}`)).toMatchObject([
    { revision: 4, documents: [original, signed] },
  ])
})

test("外の書類の ID は、同時に記録しても一つの記録だけが持ち、取り消した後も空かない", async () => {
  const { db, save } = await setup()
  const external = { service: "Signing service", id: "doc-shared" }
  const drafts = [signatureOf(), signatureOf()]
  for (const draft of drafts) {
    expect(await save(draft)).toMatchObject({ status: 200 })
  }
  const finishedWith = (external_document: typeof external) => ({
    ...completedAfter(sentAfter(signatureOf())),
    expected_revision: 0,
    external_document,
  })
  const sending = await Promise.all(
    drafts.map((draft) => save({ ...sentAfter(draft), external_document: external })),
  )
  // 済んだ署名を、二人が同時に登録した。
  const filing = await Promise.all(
    [0, 1].map(() => save(finishedWith({ ...external, id: "doc-finished" }))),
  )
  for (const attempts of [sending, filing]) {
    expect(attempts.map((attempt) => attempt.status).toSorted((a, b) => a - b)).toEqual([200, 409])
    expect(attempts.find((attempt) => attempt.status === 409)).toMatchObject({
      error: "signature_external_document_taken",
    })
  }

  const holder = drafts[sending.findIndex((attempt) => attempt.status === 200)]!
  expect(
    await save(cancelledAfter({ ...sentAfter(holder), external_document: external })),
  ).toMatchObject({ status: 200 })
  expect(await save(finishedWith({ ...external, service: "Other name" }))).toMatchObject(
    refused(409, "signature_external_document_taken"),
  )
  expect(
    (
      await db
        .prepare(
          "SELECT json_extract(snapshot_json,'$.external_document.id') AS document, count(DISTINCT record_id) AS records FROM signature_revisions WHERE document IS NOT NULL GROUP BY document ORDER BY document",
        )
        .all()
    ).results,
  ).toEqual([
    { document: "doc-finished", records: 1 },
    { document: "doc-shared", records: 1 },
  ])
})

test("紙で済んだ署名は、最初の版を締結にして、写しと共に記録する", async () => {
  const { save, upload, list } = await setup()
  const scan = await upload("signed", "%PDF-1.7 scan")
  const paper = signatureOf({
    status: "completed",
    documents: [scan],
    completed_on: "2027-04-02",
    reason: "Signed on paper",
  })
  expect(await save({ ...paper, documents: [] })).toMatchObject({ status: 400 })
  expect(await save(paper)).toMatchObject({ status: 200, revision: 1 })
  expect(await list("status=completed")).toMatchObject([
    { id: paper.id, sent_on: null, external_document: null, documents: [scan] },
  ])
  for (const status of ["sent", "cancelled"] as const) {
    const later = status === "sent" ? sentAfter(signatureOf()) : cancelledAfter(signatureOf())
    expect(await save({ ...later, expected_revision: 0 })).toMatchObject(
      refused(409, "signature_not_prepared"),
    )
  }
})

test("会社の今日より後の日を断り、日本では朝9時を待たずに、日付が変われば受ける", async () => {
  const { save } = await setup()
  const signature = signatureOf()
  expect(await save(signature)).toMatchObject({ status: 200 })
  const sent = { ...sentAfter(signature), sent_on: "2027-04-11" }
  expect(await save(sent, { now: "2027-04-10T14:59:59Z" })).toMatchObject(
    refused(409, "signature_dated_in_future"),
  )
  expect(await save(sent, { now: "2027-04-10T15:00:00Z" })).toMatchObject({ status: 200 })
})

test("期限は先の日を受け、省いた送付に引き継ぎ、期限の順の一覧は締結すると外れる", async () => {
  const { save, list, call } = await setup()
  const first = signatureOf({ expires_on: "2027-05-10" })
  const second = signatureOf({ expires_on: "2027-04-20" })
  const plain = signatureOf()
  for (const signature of [first, second, plain]) {
    expect(await save(signature)).toMatchObject({ status: 200 })
  }
  const idsBy = async (day: string) => (await list(`expires_by=${day}`)).map((row) => row.id)
  expect(await idsBy("2027-05-10")).toEqual([second.id, first.id])
  expect(await idsBy("2027-05-09")).toEqual([second.id])
  expect(await list(`id=${plain.id}`)).toMatchObject([{ expires_on: null }])
  const sent = { ...sentAfter(second), expires_on: undefined }
  expect(await save(sent)).toMatchObject({ status: 200 })
  expect(await save({ ...completedAfter(sent), expires_on: "2027-04-21" })).toMatchObject(
    refused(409, "signature_content_fixed"),
  )
  expect(await list(`id=${second.id}`)).toMatchObject([
    { status: "sent", expires_on: "2027-04-20" },
  ])
  expect(await save(completedAfter(sent))).toMatchObject({ status: 200 })
  expect(await idsBy("2027-05-10")).toEqual([first.id])
  expect(await save({ ...sentAfter(first), expires_on: "2027-03-31" })).toMatchObject(
    refused(409, "signature_sent_after_expiry"),
  )
  expect((await call(`${root}?expires_by=soon`)).status).toBe(400)
})

test("指す先と宛先の連絡先は、記録のある版だけを受ける", async () => {
  const { save, list, append, registerOpportunity } = await setup([
    "contact:read",
    "contract:read",
    "opportunity:read",
    "opportunity:stage",
    "opportunity:write",
    "purchase:read",
    "quotation:read",
  ])
  for (const type of ["opportunity", "quotation", "contract", "purchase"] as const) {
    const { id } = await (type === "opportunity" ? registerOpportunity() : append(type))
    for (const subject of [
      { type, id: crypto.randomUUID(), revision: 1 },
      // まだ無い版を先に指すと、後から足した中身に、署名が済んだことになってしまう。
      { type, id, revision: 2 },
    ]) {
      expect(await save(signatureOf({ subject }))).toMatchObject(
        refused(404, "signature_subject_not_found"),
      )
    }
    const signature = signatureOf({ subject: { type, id, revision: 1 } })
    expect(await save(signature)).toMatchObject({ status: 200 })
    expect(await list(`subject_id=${id}`)).toMatchObject([{ id: signature.id }])
  }

  const { id } = await append("contact")
  await append("contact", id, 2)
  const sending = (...revisions: number[]) =>
    signatureOf({
      signers: revisions.map((revision) => ({
        name: "Alex Example",
        contact: { id, revision },
        signed_on: null,
      })),
    })
  expect(await save(sending(1, 3))).toMatchObject(refused(404, "signature_contact_not_found"))
  expect(await save(sending(1, 2))).toMatchObject({ status: 200 })
})

test("指す先か連絡先の機能か参照の権限が無ければ、記録があるかを答えずに断り、送った後の結果は記録できる", async () => {
  const { db, save, append, fixture } = await setup(["contact:read", "contract:read"])
  const clerk = fixture.people[2]!
  await grantPermissions(db, clerk.accountId, ["signature:read", "signature:write"])
  const contract = await append("contract")
  const contact = await append("contact")
  const toContact = (id: string) =>
    signatureOf({
      signers: [{ name: "Alex Example", contact: { id, revision: 1 }, signed_on: null }],
    })
  for (const id of [contract.id, crypto.randomUUID()]) {
    const signature = signatureOf({ subject: { type: "contract", id, revision: 1 } })
    for (const options of [
      { as: clerk },
      { features: "affiliation,contact,counterparty,organization,person,signature" },
    ]) {
      expect(await save(signature, options)).toMatchObject(
        refused(403, "contract_reference_forbidden"),
      )
    }
  }
  for (const id of [contact.id, crypto.randomUUID()]) {
    for (const options of [{ as: clerk }, { features: "contract,counterparty,signature" }]) {
      expect(await save(toContact(id), options)).toMatchObject(
        refused(403, "contact_reference_forbidden"),
      )
    }
  }

  const prepared = {
    ...toContact(contact.id),
    subject: { type: "contract" as const, ...contract },
  }
  expect(await save(prepared)).toMatchObject({ status: 200 })
  const sent = sentAfter(prepared)
  expect(await save(sent, { as: clerk })).toMatchObject({ status: 200 })
  // 指す先を替えて送っても、替えた先の記録があるかは分からない。
  for (const id of [contract.id, crypto.randomUUID()]) {
    expect(
      await save(
        { ...completedAfter(sent), subject: { type: "contract", id, revision: 7 } },
        { as: clerk },
      ),
    ).toMatchObject(refused(409, "signature_content_fixed"))
  }
  expect(await save(completedAfter(sent), { as: clerk })).toMatchObject({ status: 200 })
})

test("自分が預けた、まだどの記録にも結んでいない添付だけを結ぶ", async () => {
  const { db, save, upload, fixture } = await setup()
  const original = await upload("original", "%PDF-1.7 agreement")
  expect(await save(signatureOf({ documents: [original] }))).toMatchObject({ status: 200 })
  const invalid = refused(409, "signature_document_invalid")
  for (const document of [
    // ほかの記録に結んだ添付。契約に結んだ原本も同じ。
    original,
    await upload("original", "%PDF-1.7 not mine", fixture.people[2]),
    { ...(await upload("original", "%PDF-1.7 changed")), sha256: "0".repeat(64) },
    { ...original, attachment_id: crypto.randomUUID() },
  ]) {
    expect(await save(signatureOf({ documents: [document] }))).toMatchObject(invalid)
  }
  // 同じ中身を預け直せば、別の記録に結べる。
  const copy = await upload("original", "%PDF-1.7 agreement")
  expect(copy.sha256).toBe(original.sha256)
  expect(await save(signatureOf({ documents: [copy] }))).toMatchObject({ status: 200 })
  expect(await db.prepare("SELECT count(*) AS count FROM signature_revisions").first("count")).toBe(
    2,
  )
})

test("参照と変更の権限と機能で守り、監査には識別子と版だけを残し、残せなければ返さない", async () => {
  const { db, call, save, list, fixture } = await setup()
  const reader = fixture.people[2]!
  const writer = fixture.people[3]!
  await grantPermissions(db, reader.accountId, ["signature:read"])
  await grantPermissions(db, writer.accountId, ["signature:write"])
  const signature = signatureOf({
    name: "Zebra agreement",
    reason: "Grounds",
    transaction: {
      on: "2027-04-01",
      counterparty_name: "Violet",
      currency: "JPY",
      amount_minor: 123456789,
    },
  })
  const filtered = `${root}?counterparty_name=Violet&currency=JPY&min_amount_minor=123456789`
  for (const as of [reader, writer]) {
    expect(await save(signature, { as })).toMatchObject({ status: 403 })
  }
  expect(await save(signature)).toMatchObject({ status: 200 })
  expect((await call(filtered, undefined, { as: reader })).status).toBe(200)
  expect((await call(filtered, undefined, { as: writer })).status).toBe(403)
  expect((await call(filtered, undefined, { features: "contract,counterparty" })).status).toBe(404)
  for (const query of ["history=true", "status=done", "subject_id=1", "external_document_id="]) {
    expect((await call(`${root}?${query}`)).status).toBe(400)
  }
  expect((await call(root, { ...signature, id: crypto.randomUUID(), verified: true })).status).toBe(
    400,
  )

  expect(await list("search=zebra")).toHaveLength(1)
  const events = (
    await db
      .prepare(
        "SELECT action, coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'signature.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "signature.record.saved",
    "signature.records.read",
    "signature.records.read",
  ])
  for (const event of events) {
    expect(event.detail).toContain(signature.id)
    expect(event.detail).not.toMatch(/zebra|grounds|example|violet|123456789|JPY/i)
  }

  await db
    .prepare(
      "CREATE TRIGGER block_signature_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'signature.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const unread = await call(filtered)
  expect(unread.status).toBe(503)
  expect(await unread.text()).not.toMatch(/zebra|grounds|violet|123456789/i)
  expect((await save(signatureOf())).status).not.toBe(200)
  expect(await db.prepare("SELECT count(*) AS count FROM signature_revisions").first("count")).toBe(
    1,
  )
})

test("署名の記録が指す商談と連絡先は、差し替えた後も消さない", async () => {
  const { save, remove, register, registerOpportunity } = await setup([
    "affiliation:read",
    "contact:read",
    "contact:write",
    "opportunity:read",
    "opportunity:stage",
    "opportunity:write",
    "organization:read",
    "person:read",
    "person:write",
  ])
  const signer = await register("external/people", {
    name: "Alex Example",
    kana: null,
    status: "active",
  })
  const contactOf = () =>
    register("external/contacts", {
      owner: { type: "person", person_id: signer.id },
      channel: { type: "email", address: "you@example.com" },
      purpose: "work",
      valid_from: null,
      valid_until: null,
      marketing_email: null,
      status: "active",
    })
  const contacts = [await contactOf(), await contactOf()] as const
  const opportunities = [await registerOpportunity(), await registerOpportunity()] as const
  const signature = signatureOf({
    subject: { type: "opportunity", ...opportunities[0] },
    signers: [{ name: "Alex Example", contact: contacts[0], signed_on: null }],
  })
  expect(await save(signature)).toMatchObject({ status: 200 })
  expect(
    await save(signatureOf({ id: signature.id, expected_revision: 1, reason: "Other terms" })),
  ).toMatchObject({ status: 200 })

  expect(await remove(`commerce/opportunities/${opportunities[0].id}`)).toMatchObject(
    refused(409, "opportunity_referenced"),
  )
  expect(await remove(`external/contacts/${contacts[0].id}`)).toMatchObject(
    refused(409, "contact_referenced"),
  )
  expect(await remove(`commerce/opportunities/${opportunities[1].id}`)).toMatchObject({
    status: 200,
  })
  expect(await remove(`external/contacts/${contacts[1].id}`)).toMatchObject({ status: 200 })
})

test("取引日、通貨ごとの金額、原本の取引先を組み合わせ、金額記載なしと未入力を区別する", async () => {
  const { save, list, call } = await setup()
  const transaction = {
    on: "2027-04-01",
    currency: "JPY",
    amount_minor: 500,
    counterparty_name: "Example 文具",
  }
  const entry = (changes: Partial<NonNullable<ReturnType<typeof signatureOf>["transaction"]>>) =>
    signatureOf({ transaction: { ...transaction, ...changes } })
  const first = entry({})
  const last = entry({ on: "2027-04-10", amount_minor: 800 })
  const zero = entry({ amount_minor: 0 })
  const undated = signatureOf()
  const unpriced = entry({ amount_minor: null, currency: null })
  const credit = entry({ amount_minor: -100 })
  for (const row of [
    first,
    last,
    zero,
    undated,
    unpriced,
    credit,
    entry({ currency: "USD" }),
    entry({ counterparty_name: "Example 文具販売" }),
    entry({ on: "2027-03-31" }),
    entry({ on: "2027-04-11" }),
    entry({ amount_minor: 499 }),
    entry({ amount_minor: 801 }),
  ]) {
    expect(await save(row)).toMatchObject({ status: 200 })
  }

  const dates = "transaction_from=2027-04-01&transaction_to=2027-04-10"
  const amounts = "currency=JPY&min_amount_minor=500&max_amount_minor=800"
  const party = new URLSearchParams({ counterparty_name: "example 文具" }).toString()
  const ids = async (query: string) => (await list(query)).map((row) => row.id).sort()
  const combined = `${dates}&${amounts}&${party}`
  expect(await ids(combined)).toEqual([first.id, last.id].sort())
  expect(await ids(`${combined}&offset=1&limit=1`)).toEqual([first.id, last.id].sort().slice(1))
  expect(await ids(`${dates}&${amounts}`)).toHaveLength(3)
  expect(await ids(`${dates}&${party}`)).toHaveLength(8)
  expect(await ids(`${amounts}&${party}`)).toHaveLength(4)
  expect(
    await ids("currency=JPY&min_amount_minor=0&max_amount_minor=0&transaction_status=priced"),
  ).toEqual([zero.id])
  expect(await ids("currency=JPY&max_amount_minor=-1")).toEqual([credit.id])
  expect(await ids(`transaction_status=unpriced&${party}&${dates}`)).toEqual([unpriced.id])
  expect(await ids("transaction_status=unrecorded")).toEqual([undated.id])
  expect(await ids("transaction_from=2027-04-10&transaction_to=2027-04-10")).toEqual([last.id])
  for (const query of [
    "transaction_from=2027-04-31",
    "transaction_from=2027-04-10&transaction_to=2027-04-09",
    "counterparty_name=",
    "min_amount_minor=0",
    "currency=JPY&min_amount_minor=2&max_amount_minor=1",
    "currency=JPY&min_amount_minor=",
    "currency=JPY&max_amount_minor=1.5",
    "currency=JPY&max_amount_minor=9007199254740992",
    "currency=JPY&transaction_status=unpriced",
    "transaction_status=unrecorded&transaction_from=2027-04-01",
  ]) {
    expect((await call(`${root}?${query}`)).status, query).toBe(400)
  }
  for (const changes of [
    { on: "2027-02-29" },
    { counterparty_name: " " },
    { currency: null },
    { currency: "usd" },
    { amount_minor: null },
    { amount_minor: 1.5 },
    { amount_minor: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    expect(await save(entry(changes))).toMatchObject({ status: 400 })
  }
})

test("締結した書類に取引の検索項目を足し、訂正前の値で最新の版を返さず、古い版からは読める", async () => {
  const { save, list, upload } = await setup()
  const signed = await upload("signed", "%PDF-1.7 order")
  const first = signatureOf({
    status: "completed",
    completed_on: "2027-04-03",
    documents: [signed],
  })
  expect(await save(first)).toMatchObject({ status: 200, revision: 1 })
  const transaction = {
    on: "2027-04-01",
    counterparty_name: "Vendor",
    currency: "JPY",
    amount_minor: 500,
  }
  const second = { ...first, transaction, expected_revision: 1, reason: "Added search fields" }
  const key = crypto.randomUUID()
  expect(await save(second, { key })).toMatchObject({ status: 200, revision: 2 })
  const third = {
    ...second,
    expected_revision: 2,
    reason: "Corrected from the original",
    transaction: { ...transaction, amount_minor: 550 },
  }
  expect(await save(third)).toMatchObject({ status: 200, revision: 3 })
  expect(await save(second, { key })).toMatchObject({ status: 200, revision: 2 })
  expect(await save({ ...second, transaction: third.transaction }, { key })).toMatchObject(
    refused(409, "idempotency_key_reused"),
  )
  expect(await save(second)).toMatchObject(refused(409, "signature_revision_conflict"))
  const before = "currency=JPY&max_amount_minor=500"
  expect(await list(before)).toEqual([])
  expect(await list(`id=${first.id}&history=true&${before}`)).toMatchObject([
    { revision: 2, transaction },
  ])
  expect(await list("transaction_status=unrecorded")).toEqual([])
  const next = await upload("signed", "%PDF-1.7 confirmation")
  expect(
    await save({
      ...first,
      expected_revision: 3,
      documents: [signed, next],
      reason: "Additional evidence",
    }),
  ).toMatchObject({ status: 200, revision: 4 })
  expect(await list(`id=${first.id}&history=true`)).toMatchObject([
    { revision: 4, transaction: third.transaction, documents: [signed, next] },
    { revision: 3, transaction: third.transaction, reason: third.reason, documents: [signed] },
    { revision: 2, transaction, documents: [signed] },
    { revision: 1, transaction: null, documents: [signed] },
  ])
})
