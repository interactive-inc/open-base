import { startLocalD1 } from "@tests/system/start-local-d1.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { expect, test } from "vitest"
import { attachFile } from "@tests/attach-file"
import { employedApiFixture } from "@tests/employed-api"
import { requestChannel } from "@/lib/request-channel"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const meetings = "governance/meetings"
const written = "governance/written-resolutions"
const articles = "governance/resolution-articles"
const inspections = "governance/resolution-inspections"
const everything = [
  "resolution:read",
  "resolution:write",
  "resolution:decide",
  "resolution:inspection",
  "shareholder:read",
  "shareholder:write",
]

type Json = Record<string, unknown>

async function setup(
  permissions = everything,
  features = "resolution,shareholder",
  directory: Parameters<typeof employedApiFixture>[4] = {},
) {
  let writeRevision: ((changes: ReadonlyArray<CompanyResourceDraft>) => Promise<void>) | undefined
  const api = await employedApiFixture(
    "/",
    features,
    permissions,
    0,
    directory,
    async (database) => {
      // 組織の履歴を確かめた組織に役職を置くため、配属の試験の組み立てを使う。
      const company = await createCompanyAssignmentResourceTestContext(database)
      writeRevision = company.writeRevision
      return { ...company, write: company.writeRevision }
    },
  )
  if (writeRevision === undefined) {
    throw new Error("company fixture missing")
  }
  const company = { writeRevision }
  const { call, db, fixture } = api
  const owner = { accountId: api.person.accountId, at: fixture.at }
  // 議事録の原本と、全員が署名した一つの書類。同じ会議の版と署名は、同じ書類を指せる。
  const original = await attachFile(db, owner)
  const signed = await attachFile(db, owner)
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

  // 役員等の任期を、2026年4月1日からCompanyに置く。取締役の一人は従業員を兼ねて代表取締役の任期も持ち、もう一人の
  // 取締役と監査役は従業員でない社外の人。会計参与は法人。再任する取締役は、定時株主総会の日（2026年6月25日）に前の任期
  // が終わり、同じ日に後の任期が始まる。
  const employee = fixture.people[0]!.employeeId
  const employeePerson = await db
    .prepare(
      "SELECT json_extract(attributes_json, '$.personId') AS id FROM company_resource_heads WHERE resource_type = 'employee' AND resource_id = ?",
    )
    .bind(employee)
    .first<{ id: string | null }>()
  if (!employeePerson?.id) {
    throw new Error("employee person missing")
  }
  const common = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2026-04-01"),
    effectiveTo: null,
  }
  const person = (id: string): CompanyResourceDraft => ({
    ...common,
    type: "person",
    id,
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    attributes: { officialName: "Example Officer" },
  })
  const term = (
    id: string,
    attributes: Json,
    period: { from?: string; endedOn?: string } = {},
  ): CompanyResourceDraft => ({
    ...common,
    type: "officer",
    id,
    effectiveFrom: CalendarDateValue.restore(period.from ?? "2026-04-01"),
    effectiveTo:
      period.endedOn === undefined
        ? null
        : CalendarDateValue.restore(
            new Date(Date.parse(`${period.endedOn}T00:00:00Z`) + 86_400_000)
              .toISOString()
              .slice(0, 10),
          ),
    attributes: {
      kind: "director",
      holderType: "person",
      personId: null,
      employeeId: null,
      corporateName: null,
      corporateNumber: null,
      outside: false,
      appointedOn: period.from ?? "2026-04-01",
      appointmentResolutionId: null,
      scheduledEndOn: null,
      endedOn: period.endedOn ?? null,
      endReason: period.endedOn === undefined ? null : "term-expired",
      endResolutionId: null,
      ...attributes,
    },
  })
  await company.writeRevision([
    person("person:outside-director"),
    person("person:outside-auditor"),
    person("person:reelected"),
  ])
  await company.writeRevision([
    term("officer:director-1", { personId: employeePerson.id, employeeId: employee }),
    term("officer:representative-1", {
      kind: "representative-director",
      personId: employeePerson.id,
      employeeId: employee,
    }),
    term("officer:director-2", { personId: "person:outside-director", outside: true }),
    term("officer:auditor-1", {
      kind: "auditor",
      personId: "person:outside-auditor",
      outside: true,
    }),
    term("officer:advisor-1", {
      kind: "accounting-advisor",
      holderType: "corporation",
      corporateName: "Example Tax Corporation",
      corporateNumber: "9999999999990",
    }),
    term(
      "officer:reelected-ending",
      { personId: "person:reelected" },
      {
        from: "2024-06-25",
        endedOn: "2026-06-25",
      },
    ),
    term("officer:reelected-starting", { personId: "person:reelected" }, { from: "2026-06-25" }),
  ])

  /** 取締役会の出席者。従業員を兼ねる代表取締役、社外取締役、社外監査役。 */
  const board = () => [
    {
      id: crypto.randomUUID(),
      kind: "director",
      officer_id: "officer:director-1",
      method: "in_person",
    },
    {
      id: crypto.randomUUID(),
      kind: "director",
      officer_id: "officer:director-2",
      method: "online",
    },
    {
      id: crypto.randomUUID(),
      kind: "auditor",
      officer_id: "officer:auditor-1",
      method: "in_person",
    },
  ]
  const meetingOf = (extra: Json = {}) => {
    const attendees = (extra.attendees as Json[] | undefined) ?? board()
    return {
      id: crypto.randomUUID(),
      expected_revision: 0,
      body: "board",
      title: "Regular board meeting",
      held_on: "2026-06-25",
      opened_at: "10:00",
      closed_at: "11:00",
      place: "Head office meeting room",
      online_method: "Video conference",
      chair_attendee_id: attendees[0]!.id,
      attendees,
      agenda: [
        {
          id: crypto.randomUUID(),
          number: 1,
          title: "Approve the budget",
          kind: "resolution",
          proposer: null,
        },
        {
          id: crypto.randomUUID(),
          number: 2,
          title: "Business report",
          kind: "report",
          proposer: null,
        },
      ],
      status: "held",
      reason: "Held as scheduled",
      ...extra,
    }
  }
  type Meeting = ReturnType<typeof meetingOf>
  const resultOf = (meeting: Meeting, index: number, extra: Json = {}) => {
    const item = meeting.agenda[index]!
    return {
      agenda_item_id: item.id,
      meeting_id: meeting.id,
      expected_revision: 0,
      result: item.kind === "report" ? "reported" : "adopted",
      votes: item.kind === "report" ? null : { for: 2, against: 0, abstained: 0 },
      special_interest_attendee_ids: [],
      summary: null,
      reason: "Recorded after the meeting",
      ...extra,
    }
  }
  const minutesOf = (meeting: Meeting, extra: Json = {}) => ({
    meeting_id: meeting.id,
    expected_revision: 0,
    status: "draft",
    form: "electronic",
    proceedings: "The chair opened the meeting and the budget was approved.",
    statements: null,
    author_attendee_id: meeting.attendees[0]!.id,
    notes: null,
    original,
    correction_reason: null,
    ...extra,
  })
  const signatureOf = (
    meeting: Meeting,
    attendeeId: string,
    revision: number,
    extra: Json = {},
  ) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    meeting_id: meeting.id,
    minutes_revision: revision,
    attendee_id: attendeeId,
    method: "electronic_signature",
    verification: {
      ...signed,
      outcome: "verified",
      verifier: "Example signature service",
      verified_at: "2026-06-26T09:00:00+09:00",
    },
    note: null,
    ...extra,
  })
  /** 会議を開催した記録にし、すべての議題に結果を記録する。 */
  const heldWithResults = async (extra: Json = {}) => {
    const meeting = meetingOf(extra)
    await ok(meetings, meeting)
    for (const index of meeting.agenda.keys()) {
      await ok(`${meetings}/${meeting.id}/resolutions`, resultOf(meeting, index))
    }
    return meeting
  }
  /** 株主名簿の記載を登録する。 */
  const shareholder = async (extra: Json = {}) => {
    const record = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "corporation",
      name: "Example Holdings",
      address: "1-1 Example Town",
      effective_on: "2026-04-01",
      reason: "Incorporation",
      ...extra,
    }
    await ok("governance/shareholders", record)
    return record
  }
  return {
    ...api,
    signed,
    company,
    person,
    term,
    send,
    failure,
    ok,
    board,
    meetingOf,
    resultOf,
    minutesOf,
    signatureOf,
    heldWithResults,
    shareholder,
  }
}

test("監査役会は再任を一人と数え、記録した票数と会議の版を照合する", async () => {
  const { company, person, term, board, meetingOf, resultOf, ok } = await setup()
  const second = { kind: "auditor", personId: "person:another-auditor" }
  await company.writeRevision([person(second.personId)])
  await company.writeRevision([
    term("officer:second-ending", second, { endedOn: "2026-06-25" }),
    term("officer:second-starting", second, { from: "2026-06-25" }),
  ])
  const meeting = meetingOf({
    body: "audit_board",
    attendees: board().filter((a) => a.kind === "auditor"),
  })
  await ok(meetings, meeting)
  const path = `${meetings}/${meeting.id}`
  await ok(
    `${path}/resolutions`,
    resultOf(meeting, 0, { votes: { for: 1, against: 0, abstained: 0 } }),
  )
  await company.writeRevision([person("person:third-auditor")])
  await company.writeRevision([
    term("officer:third", { kind: "auditor", personId: "person:third-auditor" }),
  ])
  const detail = await ok<{ resolutions: Json[]; meeting: Json }>(path)
  expect(detail.meeting).toMatchObject({ frozen: { audit_board_size: 2 } })
  expect(detail.resolutions).toHaveLength(1)
  expect(detail.resolutions[0]).toMatchObject({
    result: "adopted",
    audit_board_tally: {
      members: 2,
      attending: 1,
      total: 1,
      for_over_half: false,
      exceeds_attendance: false,
    },
  })
  await ok(`${path}/resolutions`, resultOf(meeting, 0, { expected_revision: 1 }))
  const updated = await ok<{ resolutions: Json[] }>(path)
  expect(updated.resolutions.find((row) => row.revision === 2)).toMatchObject({
    audit_board_tally: { for_over_half: null, exceeds_attendance: true },
  })
})

test("株主総会と取締役会は機能と参照の権限を求め、記録、決議、請求はそれぞれの権限を求める", async () => {
  const { send, failure, grant, meetingOf } = await setup(["resolution:read"])
  expect((await send(meetings)).status).toBe(200)
  expect((await send(written)).status).toBe(200)
  expect((await send(articles)).status).toBe(200)
  expect((await send(inspections)).status).toBe(200)
  expect((await send(meetings, undefined, { enabled: "shareholder" })).status).toBe(404)
  const meeting = meetingOf()
  expect(await failure(meetings, meeting)).toEqual({ status: 403, message: "permission_required" })
  await grant("resolution:write").run()
  expect((await send(meetings, meeting)).status).toBe(200)
  const result = {
    agenda_item_id: meeting.agenda[0]!.id,
    meeting_id: meeting.id,
    expected_revision: 0,
    result: "adopted",
    votes: null,
    special_interest_attendee_ids: [],
    summary: null,
    reason: "Recorded",
  }
  expect(await failure(`${meetings}/${meeting.id}/resolutions`, result)).toEqual({
    status: 403,
    message: "permission_required",
  })
  // 確定は決議の記録の権限を、下書きは記録の権限を求める。
  const draft = {
    meeting_id: meeting.id,
    expected_revision: 0,
    status: "confirmed",
    form: "paper",
    proceedings: "Proceedings",
    statements: null,
    author_attendee_id: null,
    notes: null,
    original: null,
    correction_reason: null,
  }
  expect(await failure(`${meetings}/${meeting.id}/minutes`, draft)).toEqual({
    status: 403,
    message: "permission_required",
  })
  expect(
    (await send(`${meetings}/${meeting.id}/minutes`, { ...draft, status: "draft" })).status,
  ).toBe(200)
  expect(
    await failure(inspections, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      target: { type: "minutes", meeting_id: meeting.id },
      requester: { type: "creditor", name: "Example Lender" },
      kinds: ["inspection"],
      stated_reason: "To check the approval",
      received_on: "2026-07-01",
      court_permission: null,
      status: "received",
      responded_on: null,
      refusal_reason: null,
      note: null,
    }),
  ).toEqual({ status: 403, message: "permission_required" })
})

test("参照の権限が無ければ記録の権限があっても拒否し、株主を指すには株主名簿の機能と参照の権限を求める", async () => {
  const { failure } = await setup(["resolution:write", "resolution:decide"])
  expect(await failure(meetings)).toEqual({ status: 403, message: "permission_required" })
  const api = await setup(["resolution:read", "resolution:write"])
  const attendees = [
    {
      id: crypto.randomUUID(),
      kind: "shareholder",
      shareholder_id: crypto.randomUUID(),
      method: "in_person",
      proxy_name: null,
    },
  ]
  const meeting = api.meetingOf({ body: "shareholders", attendees })
  expect(await api.failure(meetings, meeting)).toEqual({
    status: 403,
    message: "shareholder_reference_forbidden",
  })
})

test("出席する取締役、監査役、株主は会議の日の任期と記載の版を区分と社外の旨とともに固定し、後の版の変更で固定した版は変わらない", async () => {
  const api = await setup()
  const { ok, failure, board, meetingOf, shareholder, company } = api
  const holder = await shareholder()
  const attendees = [
    ...board(),
    {
      id: crypto.randomUUID(),
      kind: "shareholder",
      shareholder_id: holder.id,
      method: "proxy",
      proxy_name: "Example Proxy",
    },
  ]
  const meeting = meetingOf({ body: "shareholders", attendees })
  expect(await ok(meetings, meeting)).toEqual({ id: meeting.id, revision: 1 })
  // 会議の後に記載と任期を改めても、固定した版は会議の日の版のまま。
  await ok("governance/shareholders", {
    ...holder,
    expected_revision: 1,
    name: "Example Holdings Renamed",
    effective_on: "2026-07-01",
    reason: "Renamed",
  })
  const before = await ok<{
    meeting: Json & { frozen: { officers: Json[]; shareholders: Json[] } }
  }>(`${meetings}/${meeting.id}`)
  expect(before.meeting.frozen.shareholders).toEqual([
    { attendee_id: attendees[3]!.id, shareholder_id: holder.id, shareholder_revision: 1 },
  ])
  expect(before.meeting.frozen.officers).toEqual([
    expect.objectContaining({
      officer_id: "officer:director-1",
      officer_revision: 1,
      kind: "director",
      employee_id: api.fixture.people[0]!.employeeId,
      outside: false,
      representative: { officer_id: "officer:representative-1", officer_revision: 1 },
    }),
    expect.objectContaining({
      officer_id: "officer:director-2",
      kind: "director",
      person_id: "person:outside-director",
      employee_id: null,
      outside: true,
      representative: null,
    }),
    expect.objectContaining({
      officer_id: "officer:auditor-1",
      kind: "auditor",
      employee_id: null,
      outside: true,
      representative: null,
    }),
  ])
  await company.writeRevision([
    {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "officer",
      id: "officer:director-2",
      revision: 2,
      state: "active",
      effectiveFrom: CalendarDateValue.restore("2026-04-01"),
      effectiveTo: null,
      attributes: {
        kind: "director",
        holderType: "person",
        personId: "person:outside-director",
        employeeId: null,
        corporateName: null,
        corporateNumber: null,
        outside: true,
        appointedOn: "2026-04-01",
        appointmentResolutionId: null,
        scheduledEndOn: "2028-06-30",
        endedOn: null,
        endReason: null,
        endResolutionId: null,
      },
    },
  ])
  const unchanged = await ok<{
    meeting: Json & { frozen: { officers: Json[] } }
  }>(`${meetings}/${meeting.id}`)
  expect(unchanged.meeting.frozen.officers[1]).toMatchObject({ officer_revision: 1 })
  // 次の版は、その時のCompanyの版で同じ会議の日の任期を読み直す。
  expect(await ok(meetings, { ...meeting, expected_revision: 1, reason: "Corrected" })).toEqual({
    id: meeting.id,
    revision: 2,
  })
  const after = await ok<{
    meeting: Json & { frozen: { officers: Json[]; shareholders: Json[] } }
  }>(`${meetings}/${meeting.id}`)
  expect(after.meeting.frozen.officers[1]).toMatchObject({ officer_revision: 2 })
  expect(after.meeting.frozen.shareholders[0]).toMatchObject({ shareholder_revision: 1 })
  // 会議の日に任期の無い役員と、記載の無い株主は指せない。
  expect(await failure(meetings, meetingOf({ held_on: "2026-03-31" }))).toEqual({
    status: 404,
    message: "resolution_officer_not_found",
  })
  expect(
    await failure(
      meetings,
      meetingOf({
        body: "shareholders",
        held_on: "2026-03-31",
        attendees: [attendees[3]!],
      }),
    ),
  ).toEqual({ status: 404, message: "shareholder_not_found" })
  const later = meetingOf({
    body: "shareholders",
    held_on: "2026-07-10",
    attendees: [attendees[3]!],
  })
  await ok(meetings, later)
  const latest = await ok<{ meeting: { frozen: { shareholders: Json[] } } }>(
    `${meetings}/${later.id}`,
  )
  expect(latest.meeting.frozen.shareholders[0]).toMatchObject({ shareholder_revision: 2 })
})

test("会議の版は冪等な再送で同じ版を返し、版の競合、会議体の変更、今日より後の開催を拒む", async () => {
  const { ok, failure, meetingOf } = await setup()
  const meeting = meetingOf({ status: "scheduled", closed_at: null })
  const key = crypto.randomUUID()
  expect(await ok(meetings, meeting, { key })).toEqual({ id: meeting.id, revision: 1 })
  expect(await ok(meetings, meeting, { key })).toEqual({ id: meeting.id, revision: 1 })
  expect(await failure(meetings, { ...meeting, title: "Other" }, { key })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  expect(await failure(meetings, meeting)).toEqual({
    status: 409,
    message: "resolution_meeting_revision_conflict",
  })
  expect(
    await failure(meetings, { ...meeting, expected_revision: 1, body: "shareholders" }),
  ).toEqual({
    status: 409,
    message: "resolution_meeting_body_fixed",
  })
  expect(await failure(meetings, meetingOf({ held_on: "2099-01-01" }))).toEqual({
    status: 409,
    message: "resolution_meeting_held_in_future",
  })
  expect((await failure(meetings, meeting, { key: "not-a-uuid" })).status).toBe(400)
  const list = await ok<{ data: Json[] }>(`${meetings}?body=board&status=scheduled`)
  expect(list.data.map((row) => row.id)).toEqual([meeting.id])
})

test("取締役会の議事録は、出席した取締役と監査役の全員の検証できた署名がそろうまで確定せず、確定は人の本人だけが行う", async () => {
  const { ok, failure, send, minutesOf, signatureOf, resultOf, meetingOf } = await setup()
  const meeting = meetingOf()
  await ok(meetings, meeting)
  const minutes = `${meetings}/${meeting.id}/minutes`
  const draft = minutesOf(meeting)
  expect(await ok(minutes, draft)).toEqual({ id: meeting.id, revision: 1 })
  const confirm = { ...draft, expected_revision: 1, status: "confirmed" }
  expect(await failure(minutes, confirm)).toEqual({
    status: 409,
    message: "resolution_minutes_results_missing",
  })
  // 結果を記録したら、結果の版を読んだ下書きを足してから確定する。
  for (const index of meeting.agenda.keys()) {
    await ok(`${meetings}/${meeting.id}/resolutions`, resultOf(meeting, index))
  }
  expect(await failure(minutes, confirm)).toEqual({
    status: 409,
    message: "resolution_minutes_results_changed",
  })
  await ok(minutes, { ...draft, expected_revision: 1 })
  const ready = { ...draft, expected_revision: 2, status: "confirmed" }
  expect(await failure(minutes, ready)).toEqual({
    status: 409,
    message: "resolution_minutes_signatures_missing",
  })
  const signatures = `${meetings}/${meeting.id}/signatures`
  // 二人目の取締役と監査役は従業員でない社外の人で、役員等の任期で署名する。
  const [director1, director2, auditor] = meeting.attendees
  expect(
    await failure(
      signatures,
      signatureOf(meeting, director1!.id as string, 2, { method: "name_and_seal" }),
    ),
  ).toEqual({ status: 409, message: "resolution_signature_method_mismatch" })
  expect(await failure(signatures, signatureOf(meeting, director1!.id as string, 1))).toEqual({
    status: 409,
    message: "resolution_signature_target_invalid",
  })
  await ok(signatures, signatureOf(meeting, director1!.id as string, 2))
  await ok(signatures, signatureOf(meeting, director2!.id as string, 2))
  const failed = signatureOf(meeting, auditor!.id as string, 2)
  await ok(signatures, {
    ...failed,
    verification: { ...failed.verification, outcome: "failed" },
  })
  const pending = await ok<{ unsigned_signers: string[] }>(`${meetings}/${meeting.id}`)
  expect(pending.unsigned_signers).toEqual([auditor!.id])
  expect(await failure(minutes, ready)).toEqual({
    status: 409,
    message: "resolution_minutes_signatures_missing",
  })
  await ok(signatures, signatureOf(meeting, auditor!.id as string, 2))
  // 人の代理のAIは確定できない。
  const delegated = await requestChannel.run("mcp", () => send(minutes, ready))
  expect(delegated.status).toBe(403)
  expect(await ok(minutes, ready)).toEqual({ id: meeting.id, revision: 3 })
  const detail = await ok<{ minutes: Json[]; unsigned_signers: string[]; retention: Json[] }>(
    `${meetings}/${meeting.id}`,
  )
  expect(detail.minutes.map((row) => [row.revision, row.status])).toEqual([
    [3, "confirmed"],
    [2, "draft"],
    [1, "draft"],
  ])
  expect(detail.unsigned_signers).toEqual([])
  expect(detail.retention).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2036-06-25" },
  ])
})

test("確定した議事録は変えず、結果も記録せず、訂正は理由を付けた新しい版にして新しい署名を求める", async () => {
  const local = await startLocalD1({ migrated: ["original", "restored"] })
  const storage = createAttachmentStorage()
  const directory = { ...storage.env, DB: await local.database("original") }
  const api = await setup(undefined, undefined, directory)
  const file = async (content: string) => {
    const saved = await storage.store(api.db, {
      ownerAccountId: api.fixture.people[0]!.accountId,
      at: api.fixture.at,
      name: "minutes.pdf",
      content: "%PDF-1.7 " + content,
    })
    return { attachment_id: saved.attachment_id, sha256: saved.sha256 }
  }
  const oldOriginal = await file("old")
  const oldSign = await file("old signature")
  const newOriginal = await file("new")
  const newSign = await file("new signature")
  const { ok, failure, minutesOf, signatureOf, resultOf, heldWithResults } = api
  const meeting = await heldWithResults()
  const minutes = `${meetings}/${meeting.id}/minutes`
  const draft = minutesOf(meeting, { original: oldOriginal })
  await ok(minutes, draft)
  for (const attendee of meeting.attendees) {
    const signature = signatureOf(meeting, attendee.id as string, 1)
    await ok(`${meetings}/${meeting.id}/signatures`, {
      ...signature,
      verification: { ...signature.verification, ...oldSign },
    })
  }
  await ok(minutes, { ...draft, expected_revision: 1, status: "confirmed" })
  expect(
    await failure(`${meetings}/${meeting.id}/resolutions`, {
      ...resultOf(meeting, 0, { result: "rejected" }),
      expected_revision: 1,
    }),
  ).toEqual({ status: 409, message: "resolution_minutes_confirmed" })
  expect(await failure(minutes, { ...draft, expected_revision: 2 })).toEqual({
    status: 409,
    message: "resolution_minutes_correction_invalid",
  })
  // 確定した版の行は書き換えも削除もできない。
  await expect(
    api.db.prepare("UPDATE resolution_minutes_revisions SET snapshot_json = '{}'").run(),
  ).rejects.toThrow()
  await expect(api.db.prepare("DELETE FROM resolution_minutes_revisions").run()).rejects.toThrow()
  const correction = {
    ...draft,
    original: newOriginal,
    expected_revision: 2,
    proceedings: "The chair opened the meeting and the budget was approved as amended.",
    correction_reason: "The amendment was missing",
  }
  expect(await ok(minutes, correction)).toEqual({ id: meeting.id, revision: 3 })
  // 訂正の下書きの間は結果を改められる。
  await ok(`${meetings}/${meeting.id}/resolutions`, {
    ...resultOf(meeting, 0),
    expected_revision: 1,
    summary: "Approved as amended",
  })
  await ok(minutes, { ...correction, expected_revision: 3 })
  const confirm = { ...correction, expected_revision: 4, status: "confirmed" }
  // 前の版への署名は数えない。
  expect(await failure(minutes, confirm)).toEqual({
    status: 409,
    message: "resolution_minutes_signatures_missing",
  })
  for (const attendee of meeting.attendees) {
    const signature = signatureOf(meeting, attendee.id as string, 4)
    await ok(`${meetings}/${meeting.id}/signatures`, {
      ...signature,
      verification: { ...signature.verification, ...newSign },
    })
  }
  expect(await ok(minutes, confirm)).toEqual({ id: meeting.id, revision: 5 })
  await local.snapshot("original", "restored")
  const copy = createAttachmentStorage()
  for (const key of storage.bucket.keys()) {
    await copy.bucket.put(key, storage.bucket.storedBytes(key)!.slice())
  }
  directory.DB = await local.database("restored")
  directory.ATTACHMENTS = copy.env.ATTACHMENTS
  const detail = await ok<{ minutes: Json[]; signatures: Json[] }>(`${meetings}/${meeting.id}`)
  expect(detail.minutes[0]).toMatchObject({
    status: "confirmed",
    corrects_revision: 2,
    correction_reason: "The amendment was missing",
  })
  expect(detail.minutes.find((row) => row.revision === 2)).toMatchObject({
    status: "confirmed",
    proceedings: draft.proceedings,
  })
  const path = (revision: number, id: string) =>
    `${meetings}/${meeting.id}/revisions/${revision}/documents/${id}`
  for (const [revision, original, signed, body] of [
    [2, oldOriginal, oldSign, "old"],
    [5, newOriginal, newSign, "new"],
  ] as const) {
    const signatures = detail.signatures.filter((item) => item.minutes_revision === revision - 1)
    expect(signatures).toHaveLength(meeting.attendees.length)
    for (const signature of signatures) {
      expect(signature.verification).toMatchObject(signed)
    }
    expect(await (await api.send(path(revision, original.attachment_id))).text()).toBe(
      "%PDF-1.7 " + body,
    )
    expect(await (await api.send(path(revision, signed.attachment_id))).text()).toBe(
      "%PDF-1.7 " + body + " signature",
    )
  }
  expect((await api.send(path(2, newSign.attachment_id))).status).toBe(404)
  expect((await api.send(path(5, oldOriginal.attachment_id))).status).toBe(404)
  expect((await api.send(path(6, newSign.attachment_id))).status).toBe(404)
  expect(
    (
      await api.call(
        path(2, oldSign.attachment_id),
        undefined,
        undefined,
        undefined,
        undefined,
        api.fixture.people[1]!,
      )
    ).status,
  ).toBe(403)
  expect(
    await directory.DB.prepare(
      "SELECT count(*) AS total FROM system_audit_events WHERE action='resolution_minutes.document.read' AND target_id=?",
    )
      .bind(meeting.id)
      .first("total"),
  ).toBe(4)
  await local.dispose()
})

test("株主総会の議事録は署名を求めず、本店10年と支店の写し5年の備置きの最後の日を示す", async () => {
  const { ok, minutesOf, heldWithResults } = await setup()
  const meeting = await heldWithResults({ body: "shareholders", held_on: "2026-06-30" })
  const minutes = `${meetings}/${meeting.id}/minutes`
  const draft = minutesOf(meeting, { form: "paper", original: null })
  await ok(minutes, draft)
  expect(await ok(minutes, { ...draft, expected_revision: 1, status: "confirmed" })).toEqual({
    id: meeting.id,
    revision: 2,
  })
  const detail = await ok<{ retention: Json[]; unsigned_signers: string[] }>(
    `${meetings}/${meeting.id}`,
  )
  expect(detail.retention).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2036-06-30" },
    { document: "minutes_copy", place: "branch", years: 5, keep_until: "2031-06-30" },
  ])
  expect(detail.unsigned_signers).toEqual([])
})

test("議題の結果は人の本人だけが開催した会議の議題に記録し、結果の種類と特別の利害関係を確かめる", async () => {
  const { ok, failure, send, meetingOf, resultOf } = await setup()
  const scheduled = meetingOf({ status: "scheduled", closed_at: null })
  await ok(meetings, scheduled)
  expect(await failure(`${meetings}/${scheduled.id}/resolutions`, resultOf(scheduled, 0))).toEqual({
    status: 409,
    message: "resolution_meeting_not_held",
  })
  const meeting = meetingOf()
  await ok(meetings, meeting)
  const path = `${meetings}/${meeting.id}/resolutions`
  expect(await failure(path, resultOf(meeting, 1, { result: "adopted", votes: null }))).toEqual({
    status: 409,
    message: "resolution_result_kind_mismatch",
  })
  expect(
    await failure(
      path,
      resultOf(meeting, 0, { special_interest_attendee_ids: [meeting.attendees[2]!.id] }),
    ),
  ).toEqual({ status: 409, message: "resolution_special_interest_invalid" })
  expect(await failure(`${meetings}/${scheduled.id}/resolutions`, resultOf(meeting, 0))).toEqual({
    status: 400,
    message: "meeting_mismatch",
  })
  const delegated = await requestChannel.run("mcp", () => send(path, resultOf(meeting, 0)))
  expect(delegated.status).toBe(403)
  expect(
    await ok(
      path,
      resultOf(meeting, 0, { special_interest_attendee_ids: [meeting.attendees[1]!.id] }),
    ),
  ).toEqual({ id: meeting.agenda[0]!.id, revision: 1 })
  expect(await failure(`${meetings}/${crypto.randomUUID()}`)).toEqual({
    status: 404,
    message: "resolution_meeting_not_found",
  })
})

test("取締役会の決議の省略は定款の定めを求め、全員の同意で最後に届いた同意の日時を決議の日時にする", async () => {
  const { ok, failure, send, db, signed } = await setup()
  const proposal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2026-07-01",
    proposer: { kind: "director", officer_id: "officer:director-1" },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets: [
      { id: crypto.randomUUID(), kind: "director", officer_id: "officer:director-1" },
      { id: crypto.randomUUID(), kind: "director", officer_id: "officer:director-2" },
    ],
    auditors: [{ id: crypto.randomUUID(), officer_id: "officer:auditor-1" }],
    status: "proposed",
    reason: "Proposed by the representative director",
  }
  expect(await failure(written, proposal)).toEqual({
    status: 409,
    message: "resolution_articles_not_provided",
  })
  const article = {
    expected_revision: 0,
    board_written_resolution: true,
    effective_on: "2026-04-01",
    article_reference: "Article 25",
    document: null,
    reason: "Amended at the general meeting",
  }
  expect(await ok(articles, article)).toEqual({
    id: "00000000-0000-4000-8000-000000000370",
    revision: 1,
  })
  expect(
    await failure(articles, { ...article, expected_revision: 1, effective_on: "2026-03-01" }),
  ).toEqual({ status: 409, message: "resolution_articles_effective_backward" })
  expect(await ok(written, proposal)).toEqual({ id: proposal.id, revision: 1 })
  const stored = await ok<{
    proposal: Json & { articles_revision: number; frozen: { officers: Json[] } }
  }>(`${written}/${proposal.id}`)
  expect(stored.proposal.articles_revision).toBe(1)
  expect(stored.proposal.frozen.officers).toHaveLength(4)
  const consents = `${written}/${proposal.id}/consents`
  const consentOf = (targetId: string, declaredAt: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    written_resolution_id: proposal.id,
    proposal_revision: 1,
    target_id: targetId,
    kind: "consent",
    declared_at: declaredAt,
    form: "electronic",
    document: signed,
    note: null,
    ...extra,
  })
  const [first, second] = proposal.targets
  // 後に届いた同意を先に記録しても、決議の日時は届いた日時で選ぶ。
  await ok(consents, consentOf(first!.id, "2026-07-03T00:30:00+09:00"))
  const pending = await ok<{ state: Json }>(`${written}/${proposal.id}`)
  expect(pending.state).toEqual({ status: "pending", missing: [second!.id] })
  const delegated = await requestChannel.run("mcp", () =>
    send(consents, consentOf(second!.id, "2026-07-02T10:00:00+09:00")),
  )
  expect(delegated.status).toBe(403)
  expect(await failure(consents, consentOf(first!.id, "2026-07-02T09:00:00+09:00"))).toEqual({
    status: 409,
    message: "resolution_written_target_recorded",
  })
  await ok(consents, consentOf(second!.id, "2026-07-02T10:00:00+09:00"))
  const resolved = await ok<{ state: Json; consents: Json[] }>(`${written}/${proposal.id}`)
  expect(resolved.state).toEqual({
    status: "resolved",
    resolved_at: "2026-07-03T00:30:00+09:00",
    resolved_on: "2026-07-03",
    retention: [
      { document: "written_consents", place: "head_office", years: 10, keep_until: "2036-07-03" },
    ],
  })
  expect(resolved.consents).toHaveLength(2)
  expect(
    await failure(
      consents,
      consentOf(proposal.auditors[0]!.id, "2026-07-04T10:00:00+09:00", { kind: "objection" }),
    ),
  ).toEqual({ status: 409, message: "resolution_written_resolved" })
  expect(
    await failure(written, { ...proposal, expected_revision: 1, status: "withdrawn" }),
  ).toEqual({
    status: 409,
    message: "resolution_written_resolved",
  })
  // 記録した意思表示は書き換えられない。
  await expect(
    db.prepare("UPDATE resolution_written_consents SET snapshot_json = '{}'").run(),
  ).rejects.toThrow()
})

test("議事録の原本と、全員が署名した書類は会議に紐付き、別の会議の議事録と署名には使えない", async () => {
  const { ok, failure, db, signed, minutesOf, signatureOf, heldWithResults } = await setup()
  const [meeting, other] = [await heldWithResults(), await heldWithResults()]
  const draft = minutesOf(meeting)
  await ok(`${meetings}/${meeting.id}/minutes`, draft)
  for (const attendee of meeting.attendees) {
    await ok(`${meetings}/${meeting.id}/signatures`, signatureOf(meeting, String(attendee.id), 1))
  }
  const unlinked = await db
    .prepare("SELECT count(*) AS total FROM system_attachments WHERE status <> 'linked'")
    .first<number>("total")
  expect(unlinked).toBe(0)
  const refused = { status: 409, message: "record_attachment_invalid" }
  expect(await failure(`${meetings}/${other.id}/minutes`, minutesOf(other))).toEqual(refused)
  await ok(`${meetings}/${other.id}/minutes`, minutesOf(other, { original: null }))
  const signature = signatureOf(other, String(other.attendees[0]!.id), 1)
  expect(await failure(`${meetings}/${other.id}/signatures`, signature)).toEqual(refused)
  // 前の署名と同じファイルでも、ハッシュが違えば受け付けない。
  const altered = { ...signature.verification, ...signed, sha256: "0".repeat(64) }
  expect(
    await failure(`${meetings}/${meeting.id}/signatures`, {
      ...signatureOf(meeting, String(meeting.attendees[0]!.id), 1),
      verification: altered,
    }),
  ).toEqual(refused)
})

test("監査役の異議があれば決議にせず、意思表示のある提案は内容を変えずに取り下げるだけ", async () => {
  const { ok, failure } = await setup()
  await ok(articles, {
    expected_revision: 0,
    board_written_resolution: true,
    effective_on: "2026-04-01",
    article_reference: "Article 25",
    document: null,
    reason: "Amended",
  })
  const proposal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2026-07-01",
    proposer: { kind: "director", officer_id: "officer:director-1" },
    subject: "Borrow funds",
    content: "Borrow funds from a bank.",
    targets: [
      { id: crypto.randomUUID(), kind: "director", officer_id: "officer:director-1" },
      { id: crypto.randomUUID(), kind: "director", officer_id: "officer:director-2" },
    ],
    auditors: [{ id: crypto.randomUUID(), officer_id: "officer:auditor-1" }],
    status: "proposed",
    reason: "Proposed",
  }
  await ok(written, proposal)
  const consents = `${written}/${proposal.id}/consents`
  const declaration = (targetId: string, kind: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    written_resolution_id: proposal.id,
    proposal_revision: 1,
    target_id: targetId,
    kind,
    declared_at: "2026-07-02T10:00:00+09:00",
    form: "paper",
    document: null,
    note: null,
  })
  await ok(consents, declaration(proposal.auditors[0]!.id, "objection"))
  expect(await failure(consents, declaration(proposal.targets[0]!.id, "consent"))).toEqual({
    status: 409,
    message: "resolution_written_objected",
  })
  const detail = await ok<{ state: Json }>(`${written}/${proposal.id}`)
  expect(detail.state).toEqual({ status: "objected", objected_by: [proposal.auditors[0]!.id] })
  expect(await failure(written, { ...proposal, expected_revision: 1, subject: "Changed" })).toEqual(
    {
      status: 409,
      message: "resolution_written_declared",
    },
  )
  expect(await ok(written, { ...proposal, expected_revision: 1, status: "withdrawn" })).toEqual({
    id: proposal.id,
    revision: 2,
  })
  expect(
    await failure(written, { ...proposal, expected_revision: 2, status: "withdrawn" }),
  ).toEqual({
    status: 409,
    message: "resolution_written_closed",
  })
})

test("株主総会の決議の省略は定款の定めを求めず、株主の記載を提案した日の版で固定する", async () => {
  const { ok, failure, shareholder } = await setup()
  const holder = await shareholder()
  const target = { id: crypto.randomUUID(), kind: "shareholder", shareholder_id: holder.id }
  const proposal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "shareholders",
    proposed_on: "2026-07-01",
    proposer: { kind: "shareholder", shareholder_id: holder.id },
    subject: "Elect a director",
    content: "Elect a new director.",
    targets: [target],
    auditors: [],
    status: "proposed",
    reason: "Proposed by the shareholder",
  }
  const unknown = { shareholder_id: crypto.randomUUID() }
  for (const extra of [
    { targets: [{ ...target, ...unknown }] },
    { proposer: { ...proposal.proposer, ...unknown } },
  ]) {
    expect(await failure(written, { ...proposal, ...extra })).toEqual({
      status: 404,
      message: "shareholder_not_found",
    })
  }
  await ok(written, proposal)
  await ok(`${written}/${proposal.id}/consents`, {
    id: crypto.randomUUID(),
    expected_revision: 0,
    written_resolution_id: proposal.id,
    proposal_revision: 1,
    target_id: target.id,
    kind: "consent",
    declared_at: "2026-07-01T09:00:00Z",
    form: "electronic",
    document: null,
    note: null,
  })
  const detail = await ok<{
    proposal: Json & { frozen: Json; articles_revision: null }
    state: Json
  }>(`${written}/${proposal.id}`)
  expect(detail.proposal.articles_revision).toBeNull()
  expect(detail.proposal.frozen).toEqual({
    officers: [],
    shareholders: [
      { attendee_id: target.id, shareholder_id: holder.id, shareholder_revision: 1 },
      {
        attendee_id: "00000000-0000-4000-8000-000000000000",
        shareholder_id: holder.id,
        shareholder_revision: 1,
      },
    ],
  })
  expect(detail.state).toMatchObject({ status: "resolved", resolved_on: "2026-07-01" })
})

test("閲覧と謄写の請求は記録された対象にだけ受け付け、拒んだ記録は人の本人だけが残し、名前は請求の権限を持つ人にだけ返す", async () => {
  const api = await setup()
  const { ok, failure, send, meetingOf } = api
  const meeting = meetingOf()
  await ok(meetings, meeting)
  const request = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    target: { type: "minutes", meeting_id: meeting.id },
    requester: { type: "creditor", name: "Example Lender" },
    kinds: ["inspection", "copy"],
    stated_reason: "To check the approval of the loan",
    received_on: "2026-07-01",
    court_permission: "Permission X",
    status: "received",
    responded_on: null,
    refusal_reason: null,
    note: null,
  }
  expect(await failure(inspections, request)).toEqual({
    status: 404,
    message: "resolution_minutes_not_found",
  })
  await ok(`${meetings}/${meeting.id}/minutes`, {
    meeting_id: meeting.id,
    expected_revision: 0,
    status: "draft",
    form: "paper",
    proceedings: "Proceedings",
    statements: null,
    author_attendee_id: null,
    notes: null,
    original: null,
    correction_reason: null,
  })
  expect(await ok(inspections, request)).toEqual({ id: request.id, revision: 1 })
  const refused = {
    ...request,
    expected_revision: 1,
    status: "refused",
    responded_on: "2026-07-02",
    refusal_reason: "Court permission does not cover copies",
  }
  const delegated = await requestChannel.run("mcp", () => send(inspections, refused))
  expect(delegated.status).toBe(403)
  expect(await failure(inspections, { ...refused, court_permission: null })).toEqual({
    status: 409,
    message: "resolution_inspection_content_fixed",
  })
  expect(await ok(inspections, refused)).toEqual({ id: request.id, revision: 2 })
  expect(await failure(inspections, { ...refused, expected_revision: 2 })).toEqual({
    status: 409,
    message: "resolution_inspection_closed",
  })
  const listed = await ok<{ data: Json[] }>(`${inspections}?id=${request.id}&history=true`)
  expect(listed.data.map((row) => [row.revision, row.status])).toEqual([
    [2, "refused"],
    [1, "received"],
  ])
  expect(listed.data[0]!.requester).toEqual({ type: "creditor", name: "Example Lender" })
  // 請求の権限を持たない人には名前を返さない。
  await api.db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id = ? AND permission_key = 'resolution:inspection'",
    )
    .bind(api.role)
    .run()
  const hidden = await ok<{ data: Json[] }>(inspections)
  expect(hidden.data[0]!.requester).toEqual({ type: "creditor", name: null })
})

test("再任の日は前と後の任期が並ぶが、同じ人を二度出席させず、どちらか一方の任期で出席させる", async () => {
  const { ok, failure, meetingOf, db } = await setup()
  const reelected = (officerId: string) => ({
    id: crypto.randomUUID(),
    kind: "director",
    officer_id: officerId,
    method: "in_person",
  })
  const both = meetingOf({
    attendees: [reelected("officer:reelected-ending"), reelected("officer:reelected-starting")],
  })
  expect(await failure(meetings, both)).toEqual({
    status: 409,
    message: "resolution_officer_holder_duplicate",
  })
  expect(
    await ok(meetings, meetingOf({ attendees: [reelected("officer:reelected-ending")] })),
  ).toMatchObject({ revision: 1 })
  const starting = meetingOf({ attendees: [reelected("officer:reelected-starting")] })
  await ok(meetings, starting)
  // 前の任期は退任の日の翌日から含まず、後の任期は就任の日の前日に含まない。
  expect(
    await failure(
      meetings,
      meetingOf({
        held_on: "2026-06-26",
        attendees: [reelected("officer:reelected-ending")],
      }),
    ),
  ).toEqual({ status: 404, message: "resolution_officer_not_found" })
  expect(
    await failure(
      meetings,
      meetingOf({
        held_on: "2026-06-24",
        attendees: [reelected("officer:reelected-starting")],
      }),
    ),
  ).toEqual({ status: 404, message: "resolution_officer_not_found" })
  // 合成を通らずに同じ人物を二度固定する行は、triggerが拒む。
  const stored = await db
    .prepare("SELECT snapshot_json FROM resolution_meeting_revisions WHERE record_id = ?")
    .bind(starting.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(stored!.snapshot_json) as {
    attendees: Json[]
    frozen: { officers: Json[] }
  }
  const second = {
    ...snapshot.attendees[0]!,
    id: crypto.randomUUID(),
    officer_id: "officer:reelected-ending",
  }
  const forged = {
    ...snapshot,
    id: crypto.randomUUID(),
    attendees: [...snapshot.attendees, second],
    frozen: {
      ...snapshot.frozen,
      officers: [
        ...snapshot.frozen.officers,
        {
          ...snapshot.frozen.officers[0]!,
          attendee_id: second.id,
          officer_id: "officer:reelected-ending",
        },
      ],
    },
    chair_attendee_id: null,
  }
  await expect(
    db
      .prepare(
        "INSERT INTO resolution_meeting_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) SELECT ?, 1, actor_account_id, 'forged', ?, recorded_at, ? FROM resolution_meeting_revisions WHERE record_id = ?",
      )
      .bind(forged.id, crypto.randomUUID(), JSON.stringify(forged), starting.id)
      .run(),
  ).rejects.toThrow(/resolution_meeting_frozen_invalid/)
})

test("取締役は取締役の任期、監査役は監査役の任期を指し、代表取締役の任期では出席させず、法人の会計参与は署名を求めない", async () => {
  const { ok, failure, meetingOf, minutesOf, signatureOf } = await setup()
  const attendee = (kind: string, officerId: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    kind,
    officer_id: officerId,
    method: "in_person",
    ...extra,
  })
  expect(
    await failure(
      meetings,
      meetingOf({ attendees: [attendee("director", "officer:representative-1")] }),
    ),
  ).toEqual({ status: 409, message: "resolution_officer_kind_mismatch" })
  expect(
    await failure(meetings, meetingOf({ attendees: [attendee("auditor", "officer:director-2")] })),
  ).toEqual({ status: 409, message: "resolution_officer_kind_mismatch" })
  const director = attendee("director", "officer:director-2")
  const advisor = attendee("accounting_advisor", "officer:advisor-1", {
    member_name: "Example Member",
  })
  const meeting = meetingOf({ attendees: [director, advisor] })
  await ok(meetings, meeting)
  const detail = await ok<{ meeting: { frozen: { officers: Json[] } } }>(
    `${meetings}/${meeting.id}`,
  )
  expect(detail.meeting.frozen.officers[1]).toMatchObject({
    kind: "accounting_advisor",
    holder_type: "corporation",
    person_id: null,
    outside: false,
  })
  for (const index of meeting.agenda.keys()) {
    await ok(`${meetings}/${meeting.id}/resolutions`, {
      agenda_item_id: meeting.agenda[index]!.id,
      meeting_id: meeting.id,
      expected_revision: 0,
      result: meeting.agenda[index]!.kind === "report" ? "reported" : "adopted",
      votes: null,
      special_interest_attendee_ids: [],
      summary: null,
      reason: "Recorded",
    })
  }
  const minutes = `${meetings}/${meeting.id}/minutes`
  await ok(minutes, minutesOf(meeting))
  expect(
    await failure(`${meetings}/${meeting.id}/signatures`, signatureOf(meeting, advisor.id, 1)),
  ).toEqual({ status: 409, message: "resolution_signer_not_attendee" })
  await ok(`${meetings}/${meeting.id}/signatures`, signatureOf(meeting, director.id, 1))
  expect(
    await ok(minutes, { ...minutesOf(meeting), expected_revision: 1, status: "confirmed" }),
  ).toEqual({ id: meeting.id, revision: 2 })
})

test("決議の省略は従業員でない社外取締役の同意を数え、再任の日の二つの任期を一人として拒む", async () => {
  const { ok, failure } = await setup()
  await ok(articles, {
    expected_revision: 0,
    board_written_resolution: true,
    effective_on: "2026-04-01",
    article_reference: "Article 25",
    document: null,
    reason: "Amended",
  })
  const proposalOf = (targets: Json[], proposedOn = "2026-06-25") => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "board",
    proposed_on: proposedOn,
    proposer: { kind: "director", officer_id: "officer:director-1" },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets,
    auditors: [{ id: crypto.randomUUID(), officer_id: "officer:auditor-1" }],
    status: "proposed",
    reason: "Proposed",
  })
  const director = (officerId: string) => ({
    id: crypto.randomUUID(),
    kind: "director",
    officer_id: officerId,
  })
  expect(
    await failure(
      written,
      proposalOf([director("officer:reelected-ending"), director("officer:reelected-starting")]),
    ),
  ).toEqual({ status: 409, message: "resolution_officer_holder_duplicate" })
  const outside = director("officer:director-2")
  const proposal = proposalOf([director("officer:director-1"), outside])
  await ok(written, proposal)
  const stored = await ok<{ proposal: { frozen: { officers: Json[] } } }>(
    `${written}/${proposal.id}`,
  )
  expect(stored.proposal.frozen.officers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ attendee_id: outside.id, outside: true, employee_id: null }),
      expect.objectContaining({ kind: "auditor", outside: true, employee_id: null }),
    ]),
  )
  const consent = (targetId: string, declaredAt: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    written_resolution_id: proposal.id,
    proposal_revision: 1,
    target_id: targetId,
    kind: "consent",
    declared_at: declaredAt,
    form: "electronic",
    document: null,
    note: null,
  })
  await ok(
    `${written}/${proposal.id}/consents`,
    consent(proposal.targets[0]!.id as string, "2026-06-25T10:00:00+09:00"),
  )
  await ok(`${written}/${proposal.id}/consents`, consent(outside.id, "2026-06-25T15:00:00+09:00"))
  const detail = await ok<{ state: Json }>(`${written}/${proposal.id}`)
  expect(detail.state).toMatchObject({ status: "resolved" })
})

test("株主総会の決議の省略は、対象者が上限の1000人でも、対象者を兼ねる提案者と兼ねない提案者を固定する", async () => {
  const { ok, db, shareholder } = await setup()
  const holder = await shareholder()
  const ids = Array.from({ length: 1000 }, () => crypto.randomUUID())
  await db
    .prepare(
      `INSERT INTO shareholder_revisions
        SELECT item.value, 1, actor_account_id, request_id, item.value, recorded_at,
          json_set(snapshot_json, '$.id', item.value)
        FROM shareholder_revisions, json_each(?) item`,
    )
    .bind(JSON.stringify(ids))
    .run()
  const targets = ids.map((id) => ({
    id: crypto.randomUUID(),
    kind: "shareholder",
    shareholder_id: id,
  }))
  for (const proposer of [ids[0]!, holder.id]) {
    const proposal = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      body: "shareholders",
      proposed_on: "2026-07-01",
      proposer: { kind: "shareholder", shareholder_id: proposer },
      subject: "Elect a director",
      content: "Elect a new director.",
      targets,
      auditors: [],
      status: "proposed",
      reason: "Proposed by a shareholder",
    }
    await ok(written, proposal)
    const detail = await ok<{ proposal: { frozen: { shareholders: Json[] } } }>(
      `${written}/${proposal.id}`,
    )
    expect(detail.proposal.frozen.shareholders).toHaveLength(1001)
  }
})

test("取締役会の決議の省略は、提案者も含めて役員等の100人まで受け付け、超えれば400にする", async () => {
  const { ok, send, company, person, term } = await setup()
  await ok(articles, {
    expected_revision: 0,
    board_written_resolution: true,
    effective_on: "2026-04-01",
    article_reference: "Article 25",
    document: null,
    reason: "Amended",
  })
  const names = Array.from({ length: 100 }, (_, index) => `many-${index}`)
  await company.writeRevision(names.map((name) => person(`person:${name}`)))
  await company.writeRevision(
    names.map((name) => term(`officer:${name}`, { personId: `person:${name}` })),
  )
  const proposalOf = (proposer: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2026-07-01",
    proposer: { kind: "director", officer_id: proposer },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets: names.map((name) => ({
      id: crypto.randomUUID(),
      kind: "director",
      officer_id: `officer:${name}`,
    })),
    auditors: [],
    status: "proposed",
    reason: "Proposed",
  })
  await ok(written, proposalOf("officer:many-0"))
  expect((await send(written, proposalOf("officer:director-1"))).status).toBe(400)
})

test("就任が1900年より前の役員等も、会議の出席者と決議の省略の対象者にできる", async () => {
  const { ok, company, person, term, meetingOf } = await setup()
  await ok(articles, {
    expected_revision: 0,
    board_written_resolution: true,
    effective_on: "2026-04-01",
    article_reference: "Article 25",
    document: null,
    reason: "Amended",
  })
  await company.writeRevision([
    {
      ...person("person:founder"),
      effectiveFrom: CalendarDateValue.restore("1899-01-01"),
    },
  ])
  await company.writeRevision([
    term("officer:founder", { personId: "person:founder" }, { from: "1899-12-31" }),
  ])
  const founder = { id: crypto.randomUUID(), kind: "director", officer_id: "officer:founder" }
  await ok(meetings, meetingOf({ attendees: [{ ...founder, method: "in_person" }] }))
  await ok(written, {
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "board",
    proposed_on: "2026-07-01",
    proposer: { kind: "director", officer_id: "officer:founder" },
    subject: "Open a branch office",
    content: "Open a branch office in Example City.",
    targets: [founder],
    auditors: [],
    status: "proposed",
    reason: "Proposed",
  })
})

test("1900年より前の日時の同意は400にし、提案を読めるまま残す", async () => {
  const { ok, send, shareholder } = await setup()
  const holder = await shareholder()
  const target = { id: crypto.randomUUID(), kind: "shareholder", shareholder_id: holder.id }
  const proposal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    body: "shareholders",
    proposed_on: "2026-07-01",
    proposer: { kind: "shareholder", shareholder_id: holder.id },
    subject: "Elect a director",
    content: "Elect a new director.",
    targets: [target],
    auditors: [],
    status: "proposed",
    reason: "Proposed by the shareholder",
  }
  await ok(written, proposal)
  const consent = await send(`${written}/${proposal.id}/consents`, {
    id: crypto.randomUUID(),
    expected_revision: 0,
    written_resolution_id: proposal.id,
    proposal_revision: 1,
    target_id: target.id,
    kind: "consent",
    declared_at: "0026-12-20T00:00:00Z",
    form: "electronic",
    document: null,
    note: null,
  })
  expect(consent.status).toBe(400)
  const detail = await ok<{ state: Json }>(`${written}/${proposal.id}`)
  expect(detail.state).toEqual({ status: "pending", missing: [target.id] })
})
