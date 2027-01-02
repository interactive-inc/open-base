import { expect, test } from "vitest"
import { paymentRequestApi } from "@tests/accounting/payment-request-api"
import { grantPermissions } from "@tests/grant-permissions"

const root = "accounting/payment-requests"

const refused = (error: string) => ({ status: 409, error })

const discarded = { status: "discarded" as const, reason: "Not needed" }

test("依頼だけの人は自分の依頼だけを読んで扱い、ほかの人の依頼は無いものとして断る", async () => {
  const { call, save, list, requestOf } = await paymentRequestApi()
  const own = await requestOf()
  const other = await requestOf({ evidence: [] })
  expect(await save(own)).toEqual({ status: 200, id: own.id, revision: 1 })
  expect(await save(other, { as: "accountant" })).toMatchObject({ status: 200 })

  expect((await list()).map((row) => row.id)).toEqual([own.id])
  expect(await list(`id=${other.id}&history=true`)).toEqual([])
  expect((await list("", { as: "accountant" })).map((row) => row.id).toSorted()).toEqual(
    [own.id, other.id].toSorted(),
  )
  expect(await save({ ...other, ...discarded, expected_revision: 1 })).toMatchObject({
    status: 404,
    error: "payment_request_not_found",
  })

  // 任された人は、ほかの人の依頼を取り下げられるが、中身を直すことはできない。
  expect(
    await save({ ...own, expected_revision: 1, amount_minor: 1 }, { as: "accountant" }),
  ).toMatchObject(refused("payment_request_requester_only"))
  expect(await save({ ...own, ...discarded, expected_revision: 1 }, { as: "accountant" })).toEqual({
    status: 200,
    id: own.id,
    revision: 2,
  })
  expect(await list()).toMatchObject([{ status: "discarded", approval_payload: null }])

  const as = "approver" as const
  expect((await call(root, undefined, { as })).status).toBe(403)
  expect((await save(await requestOf({ evidence: [] }), { as })).status).toBe(403)
  expect((await call(root, undefined, { features: "counterparty,organization" })).status).toBe(404)
})

test("名前だけの相手には依頼の権限だけで頼め、取引先、口座、購買を指すにはそれぞれを読む権限が要る", async () => {
  const { db, save, list, requestOf, payee, transfer, purchase, people } = await paymentRequestApi()
  const as = "approver" as const
  const grant = (key: string) => grantPermissions(db, people.approver.accountId, [key])
  await grant("payment_request:request")
  const named = await requestOf({ evidence: [] })
  expect(await save(named, { as })).toMatchObject({ status: 200 })

  const paid = { ...transfer, purchase_ids: [await purchase()] }
  const request = await requestOf({ ...paid, evidence: [] })
  expect(await save(request, { as })).toMatchObject({
    status: 403,
    error: "counterparty_reference_forbidden",
  })
  await grant("counterparty:read")
  expect(await save({ ...request, ...paid }, { as })).toMatchObject({
    status: 403,
    error: "bank_account_reference_forbidden",
  })
  await grant("bank_account:read")
  expect(await save(request, { as })).toMatchObject({
    status: 403,
    error: "purchase_reference_forbidden",
  })
  await grant("purchase:read")
  expect(await save(request, { as })).toMatchObject({ status: 200 })
  expect(await list("", { as })).toHaveLength(2)

  // 口座の機能を無効にした配備では、口座を指せない。
  expect(
    await save(await requestOf({ ...transfer, evidence: [] }), {
      features: "counterparty,organization,payment-request",
    }),
  ).toMatchObject({ status: 403, error: "bank_account_reference_forbidden" })
  expect(
    await save(await requestOf({ payee, evidence: [] }), {
      features: "counterparty,organization,payment-request",
    }),
  ).toMatchObject({ status: 200 })
})

test("口座の番号は、口座を読める人と承認する人が承認の本文でだけ読め、ほかのどこにも残さない", async () => {
  const { db, call, save, list, submit, requestOf, transfer, people, review } =
    await paymentRequestApi()
  const request = await requestOf(transfer)
  expect(await save(request)).toMatchObject({ status: 200 })
  const application = await submit(request.id)
  const secret = /7654321|alex example/i

  const as = "accountant" as const
  for (const query of ["", `id=${request.id}&history=true`, "search=Office", "due_by=2099-12-31"]) {
    const response = await call(`${root}?${query}`, undefined, { as })
    const text = await response.text()
    expect(text).toContain(request.id)
    expect(text).not.toMatch(secret)
    expect(JSON.parse(text).data).toMatchObject([{ approval_payload: null }])
  }
  for (const search of ["7654321", "Alex"]) {
    expect(await list(`search=${search}`, { as })).toEqual([])
  }

  const path = `${review.applications}/${application.id}`
  expect((await call(path, undefined, { as })).status).toBe(403)
  const shown = await call(path, undefined, { as: "approver" })
  expect(shown.status).toBe(200)
  const text = await shown.text()
  for (const value of ["7654321", "Alex Example", "Example Bank", "110000", "2027-05-31"]) {
    expect(text).toContain(value)
  }
  expect(text).toContain("Example Supplier")

  // 口座の台帳と申請の本文のほかの表（監査、通知、支払依頼など）には、番号も名義も入れない。
  const tables = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    )
    .all<{ name: string }>()
  const holding: string[] = []
  for (const { name } of tables.results) {
    const rows = await db.prepare(`SELECT * FROM "${name}"`).all()
    if (secret.test(JSON.stringify(rows.results))) {
      holding.push(name)
    }
  }
  expect(holding).toEqual(["bank_account_revisions", "system_proposals"])

  await grantPermissions(db, people.accountant.accountId, ["bank_account:read"])
  const [row] = await list("", { as })
  expect(String(row?.approval_payload?.payment_request_terms)).toMatch(secret)
})

test("本人は承認できず、証憑のある依頼を本文にした承認が揃ってから、内容を変えずに記録する", async () => {
  const { save, list, submit, review, requestOf, invoice, transfer } = await paymentRequestApi()
  const empty = await requestOf({ evidence: [] })
  const approved = {
    expected_revision: 1,
    status: "approved" as const,
    application_number: 1,
    reason: "Approved",
  }
  expect(await save(empty)).toMatchObject({ status: 200 })
  expect(await list()).toMatchObject([{ approval_payload: null }])
  expect(await save({ ...empty, ...approved })).toMatchObject(
    refused("payment_request_evidence_required"),
  )

  const request = await requestOf(transfer)
  expect(await save(request)).toMatchObject({ status: 200 })
  const application = await submit(request.id)
  const record = { ...request, ...approved, application_number: application.id }
  const invalid = refused("payment_request_approval_invalid")
  await expect(review.approve(application, 0)).rejects.toThrow(/decision failed/)
  await review.approve(application, 1)
  expect(await save(record)).toMatchObject(invalid)
  await review.approve(application, 2)
  expect(await save(record, { procedure: null })).toMatchObject({
    status: 503,
    error: "payment_request_approval_unavailable",
  })
  expect(await save({ ...record, amount_minor: 1 })).toMatchObject(
    refused("invalid_payment_request_transition"),
  )

  // 承認の後に直した下書きには、前の承認を使えない。
  const added = [...request.evidence, await invoice("%PDF-1.7 corrected invoice")]
  const corrected = { ...request, expected_revision: 1, evidence: added, reason: "Add a page" }
  expect(await save(corrected)).toMatchObject({ status: 200, revision: 2 })
  expect(await save(record)).toMatchObject(refused("payment_request_revision_conflict"))
  const latest = { ...record, evidence: added, expected_revision: 2 }
  expect(await save(latest)).toMatchObject(invalid)

  const second = await submit(request.id)
  await review.approve(second, 1)
  await review.approve(second, 2)
  const final = { ...latest, application_number: second.id }
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save(final, { as: "accountant", key })).toEqual({
      status: 200,
      id: request.id,
      revision: 3,
    })
  }
  for (const extra of [
    { amount_minor: 1 },
    { due_on: "2027-06-30" },
    { payee: { name: "Other", counterparty: null }, method: null, bank_account: null },
  ]) {
    expect(await save({ ...corrected, ...extra, expected_revision: 3 })).toMatchObject(
      refused("payment_request_final"),
    )
  }
  expect(await save({ ...request, ...discarded, expected_revision: 3 })).toMatchObject(
    refused("payment_request_final"),
  )
})

test("承認した依頼は、取り消す人が別に承認を受けてから取り消す", async () => {
  const { save, list, submit, approve, approvedOf } = await paymentRequestApi()
  const approved = await approvedOf()
  const voided = {
    ...approved,
    expected_revision: 2,
    status: "voided" as const,
    reason: "Billed twice",
  }
  const invalid = refused("payment_request_approval_invalid")
  // 払うことの承認では取り消せない。
  expect(await save(voided)).toMatchObject(invalid)
  const as = "accountant" as const
  const application_number = await approve(await submit(approved.id, as))
  // 申請した人だけが、その承認で取り消しを記録できる。
  expect(await save({ ...voided, application_number })).toMatchObject(invalid)
  expect(await save({ ...voided, application_number }, { as })).toEqual({
    status: 200,
    id: approved.id,
    revision: 3,
  })
  expect(await list(`id=${approved.id}&history=true`)).toMatchObject([
    { status: "voided", application_number, approval_payload: null },
    { status: "approved", application_number: approved.application_number },
    { status: "draft", application_number: null },
  ])
})

test("取り消していない依頼は同じ購買を二つ以上で指せず、同時に届いた二つも片方だけを受ける", async () => {
  const { save, submit, approve, approvedOf, requestOf, payee, purchase } =
    await paymentRequestApi()
  const taken = refused("payment_request_purchase_taken")
  const [first, second] = [await purchase(), await purchase({ status: "accepted" })]
  const approved = await approvedOf({ payee, purchase_ids: [first] })
  const both = await requestOf({ payee, purchase_ids: [second, first] })
  expect(await save(both)).toMatchObject(taken)

  const pair = [
    await requestOf({ payee, purchase_ids: [second], evidence: [] }),
    await requestOf({ payee, purchase_ids: [second], evidence: [] }),
  ]
  const results = await Promise.all(pair.map((request) => save(request)))
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(results.find((result) => result.status === 409)).toMatchObject(taken)
  const winner = pair[results.findIndex((result) => result.status === 200)]!
  expect(await save({ ...winner, ...discarded, expected_revision: 1 })).toMatchObject({
    status: 200,
  })
  expect(await save(both)).toMatchObject(taken)

  // 取り消すと、同じ購買を指す依頼を出し直せる。
  expect(
    await save({
      ...approved,
      expected_revision: 2,
      status: "voided",
      application_number: await approve(await submit(approved.id)),
      reason: "Wrong amount",
    }),
  ).toMatchObject({ status: 200 })
  expect(await save(both)).toMatchObject({ status: 200 })
})

test("発注の前、取り消した、支払を記録した、相手の違う購買は指せず、承認を記録する前にも確かめ直す", async () => {
  const { save, list, submit, approve, requestOf, payee, purchase } = await paymentRequestApi()
  const unavailable = refused("payment_request_purchase_unavailable")
  for (const id of [
    await purchase({ status: "requested" }),
    await purchase({ status: "cancelled" }),
    await purchase({ status: "accepted", payment: { amount_minor: 110000 } }),
    await purchase({ counterparty_id: crypto.randomUUID() }),
    crypto.randomUUID(),
  ]) {
    expect(await save(await requestOf({ payee, purchase_ids: [id] }))).toMatchObject(unavailable)
  }

  const id = await purchase()
  const request = await requestOf({ payee, purchase_ids: [id] })
  expect(await save(request)).toMatchObject({ status: 200 })
  const approved = {
    ...request,
    expected_revision: 1,
    status: "approved" as const,
    application_number: await approve(await submit(request.id)),
    reason: "Approved",
  }
  await purchase(
    {
      status: "accepted",
      payment: { amount_minor: 110000, method: "bank_transfer", paid_on: "2027-05-01" },
    },
    id,
    2,
  )
  expect(await save(approved)).toMatchObject(unavailable)
  expect(await list(`purchase_id=${id}`)).toMatchObject([{ id: request.id, status: "draft" }])
})

test("口座は、その取引先の使用中の最新の版だけを指せ、承認の後に番号が変わっていれば記録しない", async () => {
  const f = await paymentRequestApi()
  const { save, send, submit, approve, approvedOf, requestOf, account, transfer } = f
  const unavailable = refused("payment_request_bank_account_unavailable")
  const other = { ...account, id: crypto.randomUUID(), number: "1111111", status: "closed" }
  expect(await send("external/bank-accounts", other)).toMatchObject({ status: 200 })
  for (const bank_account of [
    { id: account.id, revision: 2 },
    { id: other.id, revision: 1 },
    { id: crypto.randomUUID(), revision: 1 },
  ]) {
    expect(await save(await requestOf({ ...transfer, bank_account }))).toMatchObject(unavailable)
  }

  const settled = await approvedOf(transfer)
  const request = await requestOf(transfer)
  expect(await save(request)).toMatchObject({ status: 200 })
  const application_number = await approve(await submit(request.id))
  expect(
    await send("external/bank-accounts", { ...account, expected_revision: 1, number: "2222222" }),
  ).toMatchObject({ status: 200, revision: 2 })
  expect(
    await save({
      ...request,
      expected_revision: 1,
      status: "approved",
      application_number,
      reason: "Approved",
    }),
  ).toMatchObject(unavailable)

  expect(await f.list("id=" + settled.id)).toMatchObject([
    { bank_account_review: "review", bank_account: { id: account.id, revision: 1 } },
  ])
  expect(await f.list("id=" + request.id)).toMatchObject([{ bank_account_review: "review" }])
  // 番号が変わった後も、承認した依頼は、承認したときの番号を本文にして取り消せる。
  const voiding = await submit(settled.id)
  expect(
    await (await f.call(`${f.review.applications}/${voiding.id}`, undefined)).text(),
  ).toContain("7654321")
  expect(
    await save({
      ...settled,
      expected_revision: 2,
      status: "voided",
      application_number: await approve(voiding),
      reason: "The account changed",
    }),
  ).toMatchObject({ status: 200, revision: 3 })
})

test("取引先は名前と版が最新のときだけ指せ、依頼が指した取引先と口座は、取り下げた後も消せない", async () => {
  const { save, remove, requestOf, supplier, account, payee, transfer } = await paymentRequestApi()
  for (const outdated of [
    { ...payee, name: "Other" },
    { ...payee, counterparty: { id: supplier.id, revision: 2 } },
    { ...payee, counterparty: { id: crypto.randomUUID(), revision: 1 } },
  ]) {
    expect(await save(await requestOf({ payee: outdated }))).toMatchObject(
      refused("payment_request_counterparty_outdated"),
    )
  }

  const request = await requestOf(transfer)
  expect(await save(request)).toMatchObject({ status: 200 })
  expect(await save({ ...request, ...discarded, expected_revision: 1 })).toMatchObject({
    status: 200,
  })
  expect(await remove(`external/bank-accounts/${account.id}`)).toEqual(
    refused("bank_account_referenced"),
  )
  expect(await remove(`external/counterparties/${supplier.id}`)).toEqual(
    refused("counterparty_referenced"),
  )
})

test("支払依頼のどの版も指さない口座と取引先は消せる", async () => {
  const { save, remove, requestOf, supplier, account } = await paymentRequestApi()
  expect(await save(await requestOf())).toMatchObject({ status: 200 })
  for (const path of [
    `external/bank-accounts/${account.id}`,
    `external/counterparties/${supplier.id}`,
  ]) {
    expect(await remove(path)).toEqual({ status: 200, error: undefined })
  }
})

test("証憑を受け取った日は会社の日付で今日まで受け、日本の朝9時より前に日付が変わる", async () => {
  const { save, requestOf, invoice } = await paymentRequestApi()
  const request = await requestOf({
    evidence: [{ ...(await invoice()), received_on: "2027-05-01" }],
  })
  expect(await save(request, { now: "2027-04-30T14:59:59Z" })).toMatchObject(
    refused("payment_request_evidence_received_in_future"),
  )
  expect(await save(request, { now: "2027-04-30T15:00:00Z" })).toMatchObject({ status: 200 })
})

test("証憑は、依頼する本人が預けた、まだどこにも結んでいない添付だけを結ぶ", async () => {
  const { db, save, requestOf, invoice, people } = await paymentRequestApi()
  const invalid = refused("payment_request_evidence_invalid")
  const file = await invoice()
  for (const evidence of [
    [await invoice("%PDF-1.7 another", people.accountant)],
    [{ ...file, sha256: "a".repeat(64) }],
    [{ ...file, attachment_id: crypto.randomUUID() }],
  ]) {
    expect(await save(await requestOf({ evidence }))).toMatchObject(invalid)
  }
  expect(await save(await requestOf({ evidence: [file] }))).toMatchObject({ status: 200 })
  expect(await save(await requestOf({ evidence: [file] }))).toMatchObject(invalid)
  expect(
    await db.prepare("SELECT count(*) AS count FROM payment_request_revisions").first("count"),
  ).toBe(1)
})

test("同じ冪等キーの再送を一度にまとめ、重なった訂正は片方だけを受け、形の合わない依頼を断る", async () => {
  const { call, save, list, requestOf, payee, transfer } = await paymentRequestApi()
  const request = await requestOf()
  const key = crypto.randomUUID()
  const sent = await Promise.all([1, 2].map(() => save(request, { key })))
  for (const result of [...sent, await save(request, { key })]) {
    expect(result).toEqual({ status: 200, id: request.id, revision: 1 })
  }
  expect(await save({ ...request, amount_minor: 1 }, { key })).toMatchObject(
    refused("idempotency_key_reused"),
  )

  const edits = await Promise.all(
    [1, 2].map((amount_minor) => save({ ...request, expected_revision: 1, amount_minor })),
  )
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject(
    refused("payment_request_revision_conflict"),
  )
  expect(await list(`id=${request.id}&history=true`)).toHaveLength(2)

  const next = await requestOf({ evidence: [] })
  for (const extra of [
    { amount_minor: 0 },
    { currency: "yen" },
    { due_on: "2027-13-01" },
    { reason: " " },
    { application_number: 1 },
    { status: "approved" },
    { bank_account: transfer.bank_account, method: "bank_transfer" },
    { ...transfer, method: "account_transfer" },
    { payee, purchase_ids: ["one"] },
    { number: "7654321" },
  ]) {
    expect((await call(root, { ...next, ...extra })).status, JSON.stringify(extra)).toBe(400)
  }
  expect((await call(root, next, { key: "not-a-uuid" })).status).toBe(400)
  for (const query of [
    "history=true",
    "due_from=2027-06-01&due_by=2027-05-01",
    "from=2027-06-01&to=2027-05-01",
    "min_minor=2&max_minor=1",
    "status=paid",
  ]) {
    expect((await call(`${root}?${query}`)).status, query).toBe(400)
  }
})

test("監査には識別子と版だけを残し、残せなければ依頼を返さず、記録もしない", async () => {
  const { db, call, save, list, requestOf, transfer, account } = await paymentRequestApi()
  const request = await requestOf({ ...transfer, note: "Secret note" })
  expect(await save(request)).toMatchObject({ status: 200 })
  expect(await list("search=cleaning")).toHaveLength(1)

  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'payment_request.%' OR action = 'bank_account.records.read' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  // 承認の本文に口座の番号を付けて返したので、口座を読んだことも残す。
  expect(events.map((event) => event.action)).toEqual([
    "payment_request.record.saved",
    "payment_request.records.read",
    "bank_account.records.read",
  ])
  expect(events[1]?.detail).toContain(request.id)
  expect(events[2]?.detail).toContain(account.id)
  expect(events.map((event) => event.detail).join()).not.toMatch(
    /7654321|110000|example|cleaning|secret|JPY/i,
  )

  for (const target of ["bank_account", "payment_request"]) {
    await db
      .prepare(
        `CREATE TRIGGER block_${target}_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE '${target}.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`,
      )
      .run()
    const response = await call(root)
    expect(response.status).toBe(503)
    expect(await response.text()).not.toMatch(/7654321|cleaning/i)
  }
  expect((await save(await requestOf())).status).not.toBe(200)
  expect(
    await db.prepare("SELECT count(*) AS count FROM payment_request_revisions").first("count"),
  ).toBe(1)
})

test("承認前の支払予定から購買の期日と累計の不足額を確認する", async () => {
  const { requestOf, save, purchase, payee, list } = await paymentRequestApi()
  const id = await purchase({ notice: { payment_due_on: "2027-10-31" } })
  const request = {
    ...(await requestOf({ payee, purchase_ids: [id] })),
    amount_minor: 110000,
    due_on: "2027-10-30",
    installments: [
      { due_on: "2027-10-30", amount_minor: 60000 },
      { due_on: "2027-11-30", amount_minor: 50000 },
    ],
  }
  expect(await save(request)).toMatchObject({ status: 200 })
  expect(await list("id=" + request.id)).toMatchObject([
    {
      schedule_review: {
        status: "review",
        reason: "deadline_shortfall",
        deadlines: [
          { due_on: "2027-10-31", purchases: [{ id, revision: 1 }], shortfall_minor: 50000 },
        ],
      },
    },
  ])
  expect((await list("history=true&id=" + request.id))[0]).not.toHaveProperty("schedule_review")
})

test("分割の支払依頼は各回の期日と金額も承認し、二回目の期日でも絞れる", async () => {
  const { requestOf, save, approve, submit, list } = await paymentRequestApi()
  const installments = [
    { due_on: "2027-10-30", amount_minor: 300 },
    { due_on: "2027-11-30", amount_minor: 200 },
  ]
  const record = { ...(await requestOf()), amount_minor: 500, due_on: "2027-10-30", installments }
  expect(await save({ ...record, amount_minor: 499 })).toMatchObject({ status: 400 })
  expect(await save({ ...record, installments: [installments[1], installments[0]] })).toMatchObject(
    { status: 400 },
  )
  expect(await save(record)).toMatchObject({ status: 200 })
  expect(await list("due_scope=any&due_from=2027-11-01&due_by=2027-11-30")).toMatchObject([
    { id: record.id, installments },
  ])
  expect(await list("due_scope=any&due_from=2027-11-01&due_by=2027-11-29")).toEqual([])
  const saved = (await list())[0]!
  expect(JSON.parse(String(saved.approval_payload!.payment_request_terms))).toMatchObject({
    installments,
  })
  const approved = {
    ...record,
    expected_revision: 1,
    status: "approved" as const,
    application_number: await approve(await submit(record.id)),
    reason: "Approved",
  }
  expect(
    await save({
      ...approved,
      installments: [installments[0], { ...installments[1], due_on: "2027-12-01" }],
    }),
  ).toMatchObject({ status: 409 })
  expect(await save(approved)).toMatchObject({ status: 200 })
})
