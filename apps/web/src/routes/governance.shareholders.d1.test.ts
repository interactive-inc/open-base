import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { recordExternalOrganization } from "@tests/external-subject"
import { requestChannel } from "@/lib/request-channel"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"

const classes = "governance/shareholder-classes"
const shareholders = "governance/shareholders"
const movements = "governance/shareholder-movements"
const register = "governance/shareholder-register"
const inspections = "governance/shareholder-inspections"
const everything = [
  "shareholder:read",
  "shareholder:personal:read",
  "shareholder:write",
  "shareholder:link",
  "shareholder:movement",
  "shareholder:inspection",
]

type Json = Record<string, unknown>

async function setup(
  permissions = everything,
  directory: Parameters<typeof employedApiFixture>[4] = {},
  features = "shareholder",
) {
  const api = await employedApiFixture("/", features, permissions, 0, directory)
  const { call, db } = api
  type Options = { key?: string; enabled?: string }
  const send = (path: string, body?: unknown, options: Options = {}) =>
    call(path, body, options.key, options.enabled)
  const failure = async (path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, message: error }
  }
  const ok = async <T = Json>(path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as T
  }
  /** 株式の種類を登録し、版を進める関数を返す。 */
  const shareClass = async (extra: Json = {}) => {
    let record: Json = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Common",
      issued_shares: 1000,
      effective_on: "2020-04-01",
      reason: "Incorporation",
      ...extra,
    }
    await ok(classes, record)
    const advance = async (change: Json) => {
      const next = {
        ...record,
        expected_revision: (record.expected_revision as number) + 1,
        reason: "Update",
        ...change,
      }
      await ok(classes, next)
      record = next
      return record
    }
    return { id: record.id as string, record: () => record, advance }
  }
  /** 名簿の記載を登録し、版を進める関数を返す。 */
  const entry = async (extra: Json = {}) => {
    let record: Json = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "individual",
      name: "Example Person ",
      address: "1-1 Example Town",
      effective_on: "2020-04-01",
      reason: "Incorporation",
      ...extra,
    }
    await ok(shareholders, record)
    const advance = async (change: Json) => {
      const next = {
        ...record,
        expected_revision: (record.expected_revision as number) + 1,
        reason: "Moved",
        ...change,
      }
      await ok(shareholders, next)
      record = next
      return record
    }
    return { id: record.id as string, record: () => record, advance }
  }
  const lineOf = (shareholderId: string, classId: string, shares: number, extra: Json = {}) => ({
    shareholder_id: shareholderId,
    class_id: classId,
    shares,
    acquired_on: shares > 0 ? "2020-04-01" : null,
    certificate_numbers: [],
    ...extra,
  })
  const movementOf = (kind: string, effectiveOn: string, lines: Json[], extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind,
    effective_on: effectiveOn,
    lines,
    evidence: [{ type: "document", description: "Minutes of the board meeting" }],
    decision: null,
    note: null,
    ...extra,
  })
  const inspectionOf = (extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    requester: { type: "shareholder", name: "Example Requester" },
    kinds: ["inspection", "copy"],
    stated_reason: "To call a general meeting",
    received_on: "2024-06-03",
    status: "received",
    responded_on: null,
    refusal_reason: null,
    note: null,
    ...extra,
  })
  const insert = (snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO shareholder_movements(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        api.person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const audited = async (action: string) =>
    (
      await db
        .prepare("SELECT metadata_json FROM system_audit_events WHERE action = ?")
        .bind(action)
        .all<{ metadata_json: string }>()
    ).results.map((row) => JSON.parse(row.metadata_json) as Json)
  return {
    ...api,
    insert,
    send,
    failure,
    ok,
    shareClass,
    entry,
    lineOf,
    movementOf,
    inspectionOf,
    audited,
  }
}

/** 普通株式1,000株を二人に発行した名簿。 */
async function founded(api: Awaited<ReturnType<typeof setup>>) {
  const common = await api.shareClass()
  const alice = await api.entry()
  const acme = await api.entry({ kind: "corporation", name: "Example Holdings" })
  await api.ok(
    movements,
    api.movementOf("issuance", "2020-04-01", [
      api.lineOf(alice.id, common.id, 600),
      api.lineOf(acme.id, common.id, 400),
    ]),
  )
  return { common, alice, acme }
}

test("株主名簿は機能と参照の権限を求め、書き込みは参照の権限と各操作の権限を求める", async () => {
  const { send, failure, grant } = await setup(["shareholder:read"])
  expect((await send(shareholders)).status).toBe(200)
  expect((await send(classes)).status).toBe(200)
  expect((await send(register)).status).toBe(200)
  expect((await send(shareholders, undefined, { enabled: "regulation" })).status).toBe(404)
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "corporation",
    name: "Example Holdings",
    address: "1-1 Example Town",
    effective_on: "2020-04-01",
    reason: "Incorporation",
  }
  expect(await failure(shareholders, record)).toEqual({
    status: 403,
    message: "permission_required",
  })
  await grant("shareholder:write").run()
  expect((await send(shareholders, record)).status).toBe(200)
  expect(
    await failure(movements, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "issuance",
      effective_on: "2020-04-01",
      lines: [
        {
          shareholder_id: record.id,
          class_id: crypto.randomUUID(),
          shares: 1,
          acquired_on: "2020-04-01",
          certificate_numbers: [],
        },
      ],
      evidence: [{ type: "document", description: "Minutes" }],
      decision: null,
      note: null,
    }),
  ).toEqual({ status: 403, message: "permission_required" })
})

test("参照の権限が無ければ書き込みの権限があっても拒否する", async () => {
  const { failure } = await setup(["shareholder:write", "shareholder:movement"])
  expect(await failure(shareholders)).toEqual({ status: 403, message: "permission_required" })
})

test("種類と記載は版を足し、冪等な再送は同じ版を返し、版の競合と区分の変更を拒む", async () => {
  const { ok, failure, shareClass, entry } = await setup()
  const common = await shareClass()
  const replayKey = crypto.randomUUID()
  const second = {
    ...common.record(),
    expected_revision: 1,
    name: "Common stock",
    reason: "Rename",
  }
  expect(await ok(classes, second, { key: replayKey })).toEqual({ id: common.id, revision: 2 })
  expect(await ok(classes, second, { key: replayKey })).toEqual({ id: common.id, revision: 2 })
  expect(await failure(classes, { ...second, name: "Other" }, { key: replayKey })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  expect(await failure(classes, { ...second, reason: "Concurrent" })).toEqual({
    status: 409,
    message: "shareholder_class_revision_conflict",
  })
  expect(
    await failure(classes, {
      ...second,
      expected_revision: 2,
      effective_on: "2019-01-01",
    }),
  ).toEqual({ status: 409, message: "shareholder_class_effective_backward" })
  const history = await ok<{ data: Json[] }>(`${classes}?id=${common.id}&history=true`)
  expect(history.data.map((row) => row.revision)).toEqual([2, 1])

  const alice = await entry()
  expect(
    await failure(shareholders, {
      ...alice.record(),
      expected_revision: 1,
      kind: "corporation",
    }),
  ).toEqual({ status: 409, message: "shareholder_kind_fixed" })
  // 名簿に書いたとおりの前後の空白も残す。
  const detail = await ok<{ shareholder: Json }>(`${shareholders}/${alice.id}`)
  expect(detail.shareholder).toMatchObject({ name: "Example Person ", withheld: false })
})

test("発行済み総数だけを改めた状態から差を調べて異動を再開し、再送しても一回だけ反映する", async () => {
  const { ok, shareClass, entry, movementOf, lineOf } = await setup()
  const common = await shareClass({ issued_shares: 100 })
  const alice = await entry()
  await ok(movements, movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 100)]))
  const date = "2021-04-01"
  await common.advance({ issued_shares: 120, effective_on: date })
  const read = () => ok(register + "?as_of=" + date)
  expect(await read()).toMatchObject({
    balanced: false,
    classes: [
      { id: common.id, revision: 2, issued_shares: 120, held_shares: 100, difference_shares: 20 },
    ],
  })
  const issue = movementOf("issuance", date, [
    lineOf(alice.id, common.id, 20, { acquired_on: date }),
  ])
  const key = crypto.randomUUID()
  const first = await ok(movements, issue, { key })
  expect(await ok(movements, issue, { key })).toEqual(first)
  expect(await read()).toMatchObject({
    balanced: true,
    classes: [{ held_shares: 120, difference_shares: 0 }],
  })
})

test("異動は持株が負になる記録と、種類の合計が有効日の発行済みの総数と合わない記録を拒む", async () => {
  const api = await setup()
  const { ok, failure, shareClass, entry, lineOf, movementOf, db } = api
  const common = await shareClass()
  const alice = await entry()
  const bob = await entry({ name: "Another Person" })
  expect(
    await failure(
      movements,
      movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 900)]),
    ),
  ).toEqual({ status: 409, message: "shareholder_class_total_mismatch" })
  await ok(movements, movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)]))
  expect(
    await failure(
      movements,
      movementOf("transfer", "2021-04-01", [
        lineOf(alice.id, common.id, -1200),
        lineOf(bob.id, common.id, 1200),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_holding_negative" })
  expect(
    await failure(
      movements,
      movementOf("transfer", "2021-04-01", [
        lineOf(alice.id, common.id, -100),
        lineOf(bob.id, common.id, 90),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_movement_kind_invalid" })
  // 消却は発行済みの総数の版を先に減らしてから記録する。
  expect(
    await failure(
      movements,
      movementOf("cancellation", "2021-04-01", [lineOf(alice.id, common.id, -100)]),
    ),
  ).toEqual({ status: 409, message: "shareholder_class_total_mismatch" })
  await common.advance({ issued_shares: 900, effective_on: "2021-04-01" })
  await ok(movements, movementOf("cancellation", "2021-04-01", [lineOf(alice.id, common.id, -100)]))
  expect(
    await failure(
      movements,
      movementOf("transfer", "2020-12-01", [
        lineOf(alice.id, common.id, -100),
        lineOf(bob.id, common.id, 100),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_movement_out_of_order" })
  expect(
    await failure(movements, movementOf("issuance", "2099-01-01", [lineOf(bob.id, common.id, 1)])),
  ).toEqual({ status: 409, message: "shareholder_movement_in_future" })
  // 記録済みの異動より前の有効日で発行済みの総数を決める版は拒む。
  expect(
    await failure(classes, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Preferred",
      issued_shares: 10,
      effective_on: "2020-06-01",
      reason: "Late registration",
    }),
  ).toEqual({ status: 409, message: "shareholder_class_before_movement" })

  // データベースも負の持株と合計の不一致を拒む。
  await expect(
    api.insert(
      movementOf("transfer", "2022-04-01", [
        lineOf(alice.id, common.id, -1000),
        lineOf(bob.id, common.id, 1000),
      ]),
    ),
  ).rejects.toThrow(/shareholder_holding_negative/)
  await expect(
    api.insert(movementOf("issuance", "2022-04-01", [lineOf(bob.id, common.id, 5)])),
  ).rejects.toThrow(/shareholder_class_total_mismatch/)
  await expect(
    api.insert(
      movementOf("transfer", "2020-05-01", [
        lineOf(alice.id, common.id, -1),
        lineOf(bob.id, common.id, 1),
      ]),
    ),
  ).rejects.toThrow(/shareholder_movement_out_of_order/)
  await expect(
    db.prepare("UPDATE shareholder_movements SET snapshot_json = snapshot_json").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM shareholder_movements").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})

test("異動は人の本人が記録し、冪等な再送は同じ記録を返し、過去の記録を書き換えない", async () => {
  const api = await setup()
  const { ok, failure, send, lineOf, movementOf, audited } = api
  const { common, alice, acme } = await founded(api)
  const transfer = movementOf(
    "transfer",
    "2022-07-01",
    [
      lineOf(alice.id, common.id, -100),
      lineOf(acme.id, common.id, 100, { acquired_on: "2022-06-20" }),
    ],
    {
      decision: {
        decided_on: "2022-06-25",
        decided_by: "Board of directors",
        reference: "Minutes 2022-06-25",
      },
    },
  )
  const delegated = await requestChannel.run("mcp", () => send(movements, transfer))
  expect(delegated.status).toBe(403)
  expect(((await delegated.json()) as { error: string }).error).toBe(
    "shareholder_human_decision_required",
  )
  const key = crypto.randomUUID()
  expect(await ok(movements, transfer, { key })).toEqual({ id: transfer.id, revision: 1 })
  expect(await ok(movements, transfer, { key })).toEqual({ id: transfer.id, revision: 1 })
  expect(await failure(movements, { ...transfer, note: "Changed" }, { key })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  expect(await failure(movements, transfer)).toEqual({
    status: 409,
    message: "shareholder_movement_exists",
  })
  const listed = await ok<{ data: Json[] }>(`${movements}?shareholder_id=${acme.id}`)
  expect(listed.data).toHaveLength(2)
  expect(listed.data.find((row) => row.id === transfer.id)).toMatchObject({
    kind: "transfer",
    decision: { decided_by: "Board of directors" },
  })
  expect((await audited("shareholder_movement.records.read")).length).toBeGreaterThan(0)
})

test("ある日の名簿は、その日に有効な種類と記載の版と、その日までの異動を当てた持株を返す", async () => {
  const api = await setup()
  const { ok, lineOf, movementOf, entry } = api
  const { common, alice, acme } = await founded(api)
  const bob = await entry({ name: "Another Person" })
  await alice.advance({ address: "2-2 Example Town", effective_on: "2022-01-01" })
  await ok(
    movements,
    movementOf("transfer", "2022-07-01", [
      lineOf(alice.id, common.id, -600),
      lineOf(bob.id, common.id, 600, { acquired_on: "2022-07-01" }),
    ]),
  )
  await common.advance({ issued_shares: 2000, effective_on: "2023-04-01" })
  await ok(
    movements,
    movementOf("split", "2023-04-01", [
      lineOf(acme.id, common.id, 400, { acquired_on: "2023-04-01" }),
      lineOf(bob.id, common.id, 600, { acquired_on: "2023-04-01" }),
    ]),
  )
  type Register = {
    classes: Json[]
    shareholders: Array<Json & { holdings: Json[] }>
  }
  const at = (date: string) => ok<Register>(`${register}?as_of=${date}`)
  const early = await at("2021-12-31")
  expect(early.classes).toEqual([
    {
      id: common.id,
      revision: 1,
      name: "Common",
      issued_shares: 1000,
      held_shares: 1000,
      difference_shares: 0,
      balanced: true,
    },
  ])
  const earlyRows = early.shareholders.map((row) => [row.id, row.revision, row.holdings])
  expect(earlyRows).toHaveLength(2)
  expect(earlyRows).toEqual(
    expect.arrayContaining([
      [
        alice.id,
        1,
        [{ class_id: common.id, shares: 600, acquired_on: "2020-04-01", certificate_numbers: [] }],
      ],
      [
        acme.id,
        1,
        [{ class_id: common.id, shares: 400, acquired_on: "2020-04-01", certificate_numbers: [] }],
      ],
    ]),
  )
  expect(early.shareholders.find((row) => row.id === alice.id)?.address).toBe("1-1 Example Town")
  const middle = await at("2022-12-31")
  const middleIds = middle.shareholders.map((row) => row.id)
  expect(middleIds).toHaveLength(2)
  expect(middleIds).toEqual(expect.arrayContaining([acme.id, bob.id]))
  const late = await at("2023-04-01")
  expect(late.classes[0]).toMatchObject({ revision: 2, issued_shares: 2000, held_shares: 2000 })
  expect(late.shareholders.find((row) => row.id === bob.id)?.holdings).toEqual([
    { class_id: common.id, shares: 1200, acquired_on: "2022-07-01", certificate_numbers: [] },
  ])
  const before = await at("2019-12-31")
  expect(before).toMatchObject({ classes: [], shareholders: [] })
  // 記載の版は有効日で選ぶ。
  const moved = await at("2022-03-01")
  expect(moved.shareholders.find((row) => row.id === alice.id)).toMatchObject({
    revision: 2,
    address: "2-2 Example Town",
  })
})

test("個人の株主の氏名と住所は専用の権限を持つ人にだけ返し、読んだ識別子と版を対象を分けて監査に残す", async () => {
  const api = await setup([
    "shareholder:read",
    "shareholder:write",
    "shareholder:movement",
    "shareholder:inspection",
  ])
  const { ok, grant, audited, inspectionOf } = api
  const { alice, acme } = await founded(api)
  const listed = await ok<{ data: Json[] }>(shareholders)
  expect(listed.data.find((row) => row.id === alice.id)).toEqual({
    id: alice.id,
    revision: 1,
    kind: "individual",
    recorded_at: expect.any(String),
    withheld: true,
  })
  expect(listed.data.find((row) => row.id === acme.id)).toMatchObject({
    name: "Example Holdings",
    withheld: false,
  })
  const detail = await ok<{ shareholder: Json; links: unknown; holdings: Json[] }>(
    `${shareholders}/${alice.id}`,
  )
  expect(detail.shareholder).not.toHaveProperty("name")
  expect(detail.links).toBeNull()
  expect(detail.holdings).toMatchObject([{ shares: 600 }])
  const withheld = await ok<{ shareholders: Json[] }>(`${register}?as_of=2021-01-01`)
  expect(withheld.shareholders.find((row) => row.id === alice.id)).not.toHaveProperty("address")
  const request = inspectionOf()
  await ok(inspections, request)
  const requests = await ok<{ data: Array<{ requester: Json }> }>(inspections)
  expect(requests.data[0]?.requester).toEqual({ type: "shareholder", name: null })
  expect(await audited("shareholder_personal.records.read")).toEqual([])
  const plain = await audited("shareholder.records.read")
  expect(plain.some((row) => JSON.stringify(row.records).includes(alice.id))).toBe(true)
  expect(JSON.stringify(plain)).not.toContain("Example Person")

  await grant("shareholder:personal:read").run()
  const revealed = await ok<{ shareholders: Json[] }>(`${register}?as_of=2021-01-01`)
  expect(revealed.shareholders.find((row) => row.id === alice.id)).toMatchObject({
    name: "Example Person ",
    address: "1-1 Example Town",
  })
  const personal = await audited("shareholder_personal.records.read")
  expect(personal).toHaveLength(1)
  expect(personal[0]?.records).toEqual(
    expect.arrayContaining([
      { id: alice.id, revision: 1 },
      { id: acme.id, revision: 1 },
    ]),
  )
  const named = await ok<{ data: Array<{ requester: Json }> }>(inspections)
  expect(named.data[0]?.requester).toEqual({ type: "shareholder", name: "Example Requester" })
})

test("結び付けは人の本人が根拠とともに記録し、相手を確かめ、記載の値を変えない", async () => {
  const api = await setup(
    [...everything, "organization:read"],
    {},
    "shareholder,organization,person",
  )
  const { ok, failure, send, db, person, grant } = api
  const { acme } = await founded(api)
  const organization = await recordExternalOrganization(db, person.accountId)
  const links = `${shareholders}/${acme.id}/links`
  const link = {
    shareholder_id: acme.id,
    expected_revision: 0,
    subject: { type: "organization", organization_id: organization.id },
    evidence: "corporate_number",
    evidence_note: "Checked the corporate number on the certificate",
    reason: "Same company",
  }
  const delegated = await requestChannel.run("mcp", () => send(links, link))
  expect(delegated.status).toBe(403)
  expect(
    await failure(links, {
      ...link,
      subject: { type: "organization", organization_id: crypto.randomUUID() },
    }),
  ).toEqual({ status: 404, message: "organization_not_found" })
  expect(
    await failure(links, { ...link, subject: { type: "person", person_id: crypto.randomUUID() } }),
  ).toEqual({ status: 403, message: "person_reference_forbidden" })
  await grant("person:read").run()
  expect(
    await failure(links, { ...link, subject: { type: "person", person_id: crypto.randomUUID() } }),
  ).toEqual({ status: 404, message: "person_not_found" })
  expect(await failure(links, { ...link, shareholder_id: crypto.randomUUID() })).toEqual({
    status: 400,
    message: "shareholder_mismatch",
  })
  expect(await ok(links, link)).toEqual({ id: acme.id, revision: 1 })
  expect(await failure(links, { ...link, expected_revision: 1 })).toEqual({
    status: 409,
    message: "shareholder_link_unchanged",
  })
  const detail = await ok<{ shareholder: Json; links: Json[] }>(`${shareholders}/${acme.id}`)
  expect(detail.shareholder).toMatchObject({ name: "Example Holdings", revision: 1 })
  expect(detail.links).toMatchObject([{ subject: link.subject, evidence: "corporate_number" }])
  // 個人情報の請求の対応は、公開の読み取りで相手に結び付いた記載だけを探せる。
  const subject = { type: "organization", organization_id: organization.id } as const
  const context = withRevisionAccess(createContext(db), {
    accountId: person.accountId,
    requestId: crypto.randomUUID(),
    now: new Date(),
    guards: [],
    disclose: async () => {},
    audit: () => [],
  })
  const readLinks = new ReadShareholdersLinkedTo(context)
  expect(await readLinks.execute({ subject })).toEqual([
    { shareholder_id: acme.id, link_revision: 1 },
  ])
  // 結び付けを外す版も人が記録し、前の版を残す。
  await ok(links, { ...link, expected_revision: 1, subject: null, reason: "Wrong company" })
  const after = await ok<{ links: Json[] }>(`${shareholders}/${acme.id}`)
  expect(after.links.map((row) => row.revision)).toEqual([2, 1])
  expect(await readLinks.execute({ subject })).toEqual([])
})

test("閲覧と謄写の請求は受け付けた内容を変えず、拒むのは人の本人が125条3項の事由で記録する", async () => {
  const { ok, failure, send, inspectionOf } = await setup()
  const request = inspectionOf()
  await ok(inspections, request)
  const refused = {
    ...request,
    expected_revision: 1,
    status: "refused",
    responded_on: "2024-06-10",
    refusal_reason: "selling_information",
    note: "The requester sells lists",
  }
  const delegated = await requestChannel.run("mcp", () => send(inspections, refused))
  expect(delegated.status).toBe(403)
  expect(((await delegated.json()) as { error: string }).error).toBe(
    "shareholder_human_decision_required",
  )
  expect((await send(inspections, { ...refused, refusal_reason: "dislike" })).status).toBe(400)
  expect((await send(inspections, { ...refused, refusal_reason: null })).status).toBe(400)
  expect(await failure(inspections, { ...refused, stated_reason: "A different reason" })).toEqual({
    status: 409,
    message: "shareholder_inspection_content_fixed",
  })
  expect(await failure(inspections, { ...refused, responded_on: "2024-06-01" })).toEqual({
    status: 409,
    message: "shareholder_inspection_responded_before_received",
  })
  expect(await ok(inspections, refused)).toEqual({ id: request.id, revision: 2 })
  expect(
    await failure(inspections, {
      ...refused,
      expected_revision: 2,
      status: "complied",
      refusal_reason: null,
    }),
  ).toEqual({ status: 409, message: "shareholder_inspection_closed" })
  // 応じた記録は人の代理のAIでも残せ、記録した人が対応した人になる。
  const complied = inspectionOf({ requester: { type: "creditor", name: "Example Lender" } })
  await ok(inspections, complied)
  const answer = await requestChannel.run("mcp", () =>
    send(inspections, {
      ...complied,
      expected_revision: 1,
      status: "complied",
      responded_on: "2024-06-04",
    }),
  )
  expect(answer.status).toBe(200)
  const history = await ok<{ data: Json[] }>(`${inspections}?id=${request.id}&history=true`)
  expect(history.data).toMatchObject([
    {
      revision: 2,
      status: "refused",
      refusal_reason: "selling_information",
      actor_account_id: expect.any(String),
    },
    { revision: 1, status: "received" },
  ])
  const answered = await ok<{ data: Json[] }>(`${inspections}?status=refused`)
  expect(answered.data.map((row) => row.id)).toEqual([request.id])
})

test("株券発行会社では株券の番号を持株ごとに追い、設定が無ければ番号を受け付けない", async () => {
  const api = await setup(everything, { SHAREHOLDER_CERTIFICATES_ISSUED: "true" })
  const { ok, failure, shareClass, entry, lineOf, movementOf } = api
  const common = await shareClass({ issued_shares: 100 })
  const alice = await entry()
  const bob = await entry({ name: "Another Person" })
  await ok(
    movements,
    movementOf("issuance", "2020-04-01", [
      lineOf(alice.id, common.id, 100, { certificate_numbers: ["A-1", "A-2"] }),
    ]),
  )
  expect(
    await failure(
      movements,
      movementOf("transfer", "2021-04-01", [
        lineOf(alice.id, common.id, -50, { certificate_numbers: ["B-9"] }),
        lineOf(bob.id, common.id, 50, { certificate_numbers: ["B-9"] }),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_certificate_not_held" })
  expect(
    await failure(
      movements,
      movementOf("transfer", "2021-04-01", [
        lineOf(alice.id, common.id, -50, { certificate_numbers: [] }),
        lineOf(bob.id, common.id, 50, { certificate_numbers: ["A-1"] }),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_certificate_duplicate" })
  await ok(
    movements,
    movementOf("transfer", "2021-04-01", [
      lineOf(alice.id, common.id, -50, { certificate_numbers: ["A-2"] }),
      lineOf(bob.id, common.id, 50, { certificate_numbers: ["A-2"] }),
    ]),
  )
  const detail = await ok<{ holdings: Json[] }>(`${shareholders}/${bob.id}`)
  expect(detail.holdings).toEqual([
    { class_id: common.id, shares: 50, acquired_on: "2020-04-01", certificate_numbers: ["A-2"] },
  ])

  const transfer = (outgoing: string[], incoming: string[]) =>
    movementOf("transfer", "2021-04-02", [
      lineOf(bob.id, common.id, -50, { certificate_numbers: outgoing }),
      lineOf(alice.id, common.id, 50, { certificate_numbers: incoming }),
    ])
  expect(await failure(movements, transfer([], []))).toEqual({
    status: 409,
    message: "shareholder_certificate_remaining",
  })
  await expect(api.insert(transfer(["A-1"], ["A-1"]))).rejects.toThrow(
    /shareholder_certificate_conflict/,
  )
  await expect(api.insert(transfer(["A-2"], ["A-1"]))).rejects.toThrow(
    /shareholder_certificate_conflict/,
  )
  await expect(api.insert(transfer(["A-2"], ["?"]))).rejects.toThrow(
    /shareholder_certificate_invalid/,
  )
  await ok(movements, transfer(["A-2"], ["A-2"]))

  const plain = await setup()
  const other = await plain.shareClass({ issued_shares: 10 })
  const carol = await plain.entry()
  expect(
    await plain.failure(
      movements,
      plain.movementOf("issuance", "2020-04-01", [
        plain.lineOf(carol.id, other.id, 10, { certificate_numbers: ["C-1"] }),
      ]),
    ),
  ).toEqual({ status: 409, message: "shareholder_certificates_not_issued" })
  const broken = await setup(everything, { SHAREHOLDER_CERTIFICATES_ISSUED: "yes" })
  expect(
    await broken.failure(
      movements,
      broken.movementOf("issuance", "2020-04-01", [broken.lineOf(carol.id, other.id, 10)]),
    ),
  ).toEqual({ status: 503, message: "shareholder_certificate_setting_invalid" })
})

test("データベースも記載の区分、請求の固定と事由、結び付けの記載、版の連番、更新と削除を拒む", async () => {
  const api = await setup()
  const { db, person, entry, ok, inspectionOf } = api
  const alice = await entry()
  const insert = (table: string, id: string, revision: number, snapshot: Json) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  await expect(
    insert("shareholder_revisions", alice.id, 2, {
      ...alice.record(),
      expected_revision: 1,
      kind: "corporation",
    }),
  ).rejects.toThrow(/shareholder_kind_fixed/)
  await expect(
    insert("shareholder_revisions", alice.id, 3, { ...alice.record(), expected_revision: 2 }),
  ).rejects.toThrow(/catalog_revision_conflict/)
  const request = inspectionOf()
  await ok(inspections, request)
  await expect(
    insert("shareholder_inspection_revisions", request.id, 2, {
      ...request,
      expected_revision: 1,
      status: "refused",
      responded_on: "2024-06-10",
      refusal_reason: null,
    }),
  ).rejects.toThrow(/CHECK/)
  await expect(
    insert("shareholder_inspection_revisions", request.id, 2, {
      ...request,
      expected_revision: 1,
      requester: { type: "creditor", name: "Someone else" },
    }),
  ).rejects.toThrow(/shareholder_inspection_content_fixed/)
  const missing = crypto.randomUUID()
  await expect(
    insert("shareholder_link_revisions", missing, 1, {
      id: missing,
      shareholder_id: missing,
      expected_revision: 0,
      subject: null,
      evidence: "document",
      evidence_note: "Note",
      reason: "Reason",
    }),
  ).rejects.toThrow(/shareholder_not_found/)
  await expect(db.prepare("DELETE FROM shareholder_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(
    db.prepare("UPDATE shareholder_inspection_revisions SET recorded_at = recorded_at").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
})
