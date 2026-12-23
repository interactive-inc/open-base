import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

const postings = "talent/recruitments/postings"
const applications = "talent/recruitments/applications"
const erasures = "talent/recruitments/erasures"
const procedure = "offer_review@1"

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

async function setup(permissions = ["recruitment:read", "recruitment:write"]) {
  const api = await employedApiFixture("/", "recruitment", permissions, 0)
  const today = api.fixture.at.toISOString().slice(0, 10)
  const selector = String(api.person.employeeId)
  const other = api.fixture.people[1]!
  /** 採用の権限を持つが、選考に関わらない人。 */
  const outsider = async (keys = ["recruitment:read", "recruitment:write"]) => {
    const role = crypto.randomUUID()
    await api.db.batch([
      api.db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:outsider','custom','Outsider',0,0)",
        )
        .bind(role),
      api.db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
        )
        .bind(crypto.randomUUID(), other.accountId, role),
      ...keys.map((key) =>
        api.db
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
          .bind(role, key),
      ),
    ])
    return other
  }
  const conditions = {
    employer: "Example Company",
    duties: "Customer support",
    duties_scope: "Duties set by the company",
    work_place: "Head office",
    work_place_scope: "Offices set by the company",
    contract: { type: "indefinite" },
    part_time: false,
    dispatch: false,
    trial_period: null,
    hours: "9:00 to 18:00 with a one hour break",
    holidays: "Saturdays and Sundays",
    wages: "Monthly salary of 250000 yen",
    insurance: "Employment, workers' accident, health and pension insurance",
    smoking: "No smoking indoors",
    non_regular: null,
  }
  const posting = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Support specialist",
    conditions,
    stages: ["Documents", "Interview"],
    selectors: [selector],
    retention_days: 30,
    status: "open",
    change: { type: "opened" },
    reason: "Open a position",
  }
  const application = (fields: Record<string, unknown> = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    posting_id: posting.id,
    posting_revision: 1,
    candidate_id: crypto.randomUUID(),
    candidate: {
      name: "Example Candidate",
      email: "candidate@example.com",
      phone: null,
      note: null,
    },
    applied_on: addDays(today, -300),
    stage: "Documents",
    status: "screening",
    evaluations: [] as unknown[],
    offer: null as unknown,
    response: null as unknown,
    closed_on: null as string | null,
    handover: null as unknown,
    change: { type: "applied" } as Record<string, unknown>,
    reason: "Received",
    ...fields,
  })
  type Application = ReturnType<typeof application>
  const step = (
    previous: Application,
    change: Record<string, unknown>,
    fields: Record<string, unknown> = {},
  ): Application => ({
    ...previous,
    ...fields,
    expected_revision: previous.expected_revision + 1,
    change,
    reason: "Step",
  })
  const list = async (path: string, query = "", as = api.person) => {
    const response = await api.call(path + query, undefined, undefined, undefined, undefined, as)
    expect(response.status).toBe(200)
    const body: { data: Record<string, unknown>[] } = await response.json()
    return body.data
  }
  return { ...api, today, selector, outsider, conditions, posting, application, step, list }
}

test("求人は機能と権限を確かめ、選考に関わる人が開いて再送を一つにまとめる", async () => {
  const { call, posting, selector, list } = await setup()
  expect((await call(postings, undefined, undefined, "none")).status).toBe(404)
  expect((await call(postings, { ...posting, selectors: [crypto.randomUUID()] })).status).toBe(403)
  expect(
    (await call(postings, { ...posting, conditions: { ...posting.conditions, part_time: true } }))
      .status,
  ).toBe(400)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(postings, posting, key)).json()).toEqual({
      id: posting.id,
      revision: 1,
    })
  }
  expect((await call(postings, { ...posting, name: "Other" }, key)).status).toBe(409)
  expect((await call(postings, posting)).status).toBe(409)
  const revised = {
    ...posting,
    expected_revision: 1,
    selectors: [selector, crypto.randomUUID()],
    change: { type: "revised" },
    reason: "Add an interviewer",
  }
  expect((await call(postings, revised)).status).toBe(409)
  expect(await list(postings, "?id=" + posting.id)).toMatchObject([
    { id: posting.id, revision: 1, selectors: [selector], retention_days: 30 },
  ])
})

test("候補者と応募は選考に関わる人だけが見て変え、閲覧を監査に残し、同時の変更は一つだけ通す", async () => {
  const { call, db, posting, application, step, outsider, list } = await setup()
  expect((await call(postings, posting)).status).toBe(200)
  const first = application()
  expect(
    (
      await call(applications, {
        ...first,
        candidate: { ...first.candidate, note: "Number 1234-5678-9012" },
      })
    ).status,
  ).toBe(400)
  expect(
    (await call(applications, { ...first, candidate: { ...first.candidate, gender: "x" } })).status,
  ).toBe(400)
  expect((await call(applications, { ...first, posting_revision: 2 })).status).toBe(404)
  expect((await call(applications, { ...first, posting_id: crypto.randomUUID() })).status).toBe(404)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(applications, first, key)).json()).toEqual({
      id: first.id,
      revision: 1,
    })
  }
  const person = await outsider()
  expect(await list(applications, "", person)).toEqual([])
  expect(await list(applications, "?id=" + first.id, person)).toEqual([])
  expect(
    (
      await call(
        applications,
        step(first, { type: "advanced" }, { stage: "Interview" }),
        undefined,
        undefined,
        undefined,
        person,
      )
    ).status,
  ).toBe(403)
  const [seen] = await list(applications, "?search=example")
  expect(seen).toMatchObject({ id: first.id, candidate: first.candidate, status: "screening" })
  const disclosed = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='recruitment_application.records.read' ORDER BY rowid DESC LIMIT 1",
    )
    .first<string>("metadata_json")
  expect(JSON.parse(disclosed!).records).toEqual([{ id: first.id, revision: 1 }])
  expect(disclosed).not.toContain("Example Candidate")
  const advanced = step(first, { type: "advanced" }, { stage: "Interview" })
  const results = await Promise.all([call(applications, advanced), call(applications, advanced)])
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(
    (await call(applications, step(advanced, { type: "advanced" }, { stage: "Other" }))).status,
  ).toBe(409)
  const removed = {
    ...posting,
    expected_revision: 1,
    selectors: [String(person.employeeId)],
    change: { type: "revised" },
    reason: "Hand over the selection",
  }
  expect((await call(postings, removed)).status).toBe(403)
  const history = await list(applications, "?id=" + first.id + "&history=true")
  expect(history.map((item) => item.revision)).toEqual([2, 1])
  const audits = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='recruitment_application.record.saved' AND target_id=?",
    )
    .bind(first.id)
    .first<number>("n")
  expect(audits).toBe(2)
})

test("内定はSystemで承認を受けた案の版だけを出し、引き渡しは台帳の従業員へ一度だけ行う", async () => {
  const { call, fixture, posting, application, step, list, today } = await setup()
  expect((await call(postings, posting)).status).toBe(200)
  const { submit, approve } = await prepareReview(fixture, call, "offer_review")
  const first = application()
  expect((await call(applications, first)).status).toBe(200)
  const interview = step(first, { type: "advanced" }, { stage: "Interview" })
  expect((await call(applications, interview)).status).toBe(200)
  const offer = {
    conditions: { ...posting.conditions, wages: "Monthly salary of 260000 yen" },
    starts_on: addDays(today, 30),
    response_due_on: null,
  }
  const proposed = step(interview, { type: "offer_proposed" }, { status: "offer_proposed", offer })
  expect((await call(applications, proposed)).status).toBe(200)
  const [listed] = await list(applications, "?id=" + first.id)
  expect(listed).toMatchObject({ condition_differences: ["wages"] })
  const payload = listed!.approval_payload as Record<string, unknown>
  expect(payload).toMatchObject({ application_id: first.id, application_revision: 3 })
  expect(JSON.stringify(payload)).not.toContain("Example Candidate")
  const item = await submit(payload)
  const offered = step(
    proposed,
    { type: "offered", application_number: item.id },
    { status: "offered" },
  )
  const save = (
    body: unknown,
    setting: string | undefined = procedure,
    key = crypto.randomUUID(),
  ) => call(applications, body, key, undefined, setting)
  expect((await save(offered, "")).status).toBe(503)
  expect((await save(offered)).status).toBe(409)
  await approve(item, 1)
  await approve(item, 2)
  expect((await save(offered, "offer_review@2")).status).toBe(409)
  expect((await save(offered)).status).toBe(200)
  const accepted = step(
    offered,
    { type: "responded" },
    { status: "accepted", response: { answer: "accepted", responded_on: today } },
  )
  expect((await call(applications, accepted)).status).toBe(200)
  const handover = (employee_id: string) =>
    step(
      accepted,
      { type: "handed_over" },
      { status: "handed_over", handover: { employee_id, handed_over_on: today } },
    )
  expect((await call(applications, handover(crypto.randomUUID()))).status).toBe(409)
  const employee = String(fixture.people[3]!.employeeId)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(applications, handover(employee), key)).json()).toEqual({
      id: first.id,
      revision: 6,
    })
  }
  expect((await call(applications, handover(employee))).status).toBe(409)
  const corrected = step(handover(employee), { type: "corrected" }, { reason: "Fix" })
  expect(
    (
      await call(applications, {
        ...corrected,
        status: "accepted",
        handover: null,
        candidate: { ...first.candidate, name: "Fixed" },
      })
    ).status,
  ).toBe(409)
  const [handed] = await list(applications, "?id=" + first.id)
  expect(handed).toMatchObject({
    status: "handed_over",
    handover: { employee_id: employee },
    approval: { application_number: item.id, offer_revision: 3 },
  })
})

test("選考を終えた候補者を期限の後に消去し、消去した事実と識別子だけを残す", async () => {
  const { call, db, posting, application, step, list, today, outsider } = await setup([
    "recruitment:read",
    "recruitment:write",
    "recruitment:erase",
  ])
  expect((await call(postings, posting)).status).toBe(200)
  const close = async (closed_on: string, candidate_id = crypto.randomUUID()) => {
    const first = application({ candidate_id })
    expect((await call(applications, first)).status).toBe(200)
    const rejected = step(first, { type: "rejected" }, { status: "rejected", closed_on })
    expect((await call(applications, rejected)).status).toBe(200)
    return rejected
  }
  const old = await close(addDays(today, -200))
  const recent = await close(addDays(today, -5))
  const open = application()
  expect((await call(applications, open)).status).toBe(200)
  const due = await list(erasures, "?due_by=" + today)
  expect(due).toEqual([
    {
      candidate_id: old.candidate_id,
      application_ids: [old.id],
      erase_due_on: addDays(today, -170),
    },
  ])
  expect((await list(erasures)).map((item) => item.candidate_id)).toEqual([
    old.candidate_id,
    recent.candidate_id,
  ])
  const person = await outsider(["recruitment:read"])
  expect((await call(erasures, undefined, undefined, undefined, undefined, person)).status).toBe(
    403,
  )
  const erase = (candidate_id: string, basis = "retention_expired", key = crypto.randomUUID()) =>
    call(erasures, { candidate_id, basis }, key)
  expect((await erase(recent.candidate_id)).status).toBe(409)
  expect((await erase(open.candidate_id, "candidate_request")).status).toBe(409)
  expect((await erase(crypto.randomUUID(), "candidate_request")).status).toBe(404)
  await expect(
    db
      .prepare(
        "DELETE FROM recruitment_application_revisions WHERE json_extract(snapshot_json,'$.candidate_id')=?",
      )
      .bind(old.candidate_id)
      .run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  const key = crypto.randomUUID()
  const results = await Promise.all([
    erase(old.candidate_id, undefined, key),
    erase(old.candidate_id, undefined, key),
  ])
  for (const response of results) {
    expect(await response.json()).toMatchObject({
      candidate_id: old.candidate_id,
      basis: "retention_expired",
      application_ids: [old.id],
    })
  }
  expect((await erase(old.candidate_id)).status).toBe(409)
  expect((await erase(old.candidate_id, "candidate_request", key)).status).toBe(409)
  const rows = await db
    .prepare(
      "SELECT count(*) AS n FROM recruitment_application_revisions WHERE json_extract(snapshot_json,'$.candidate_id')=?",
    )
    .bind(old.candidate_id)
    .first<number>("n")
  expect(rows).toBe(0)
  const record = await db
    .prepare("SELECT * FROM recruitment_erasures WHERE candidate_id=?")
    .bind(old.candidate_id)
    .first<Record<string, unknown>>()
  expect(Object.values(record!).join(" ")).not.toContain("Example Candidate")
  expect(await list(applications, "?id=" + old.id)).toEqual([])
  expect((await call(applications, application({ candidate_id: old.candidate_id }))).status).toBe(
    409,
  )
  expect((await erase(recent.candidate_id, "candidate_request")).status).toBe(200)
  const audits = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='recruitment_erasure.record.saved'",
    )
    .first<number>("n")
  expect(audits).toBe(2)
})

test("消去の期限を4桁の年で表せない終了日は400で断り、表せる最後の日は受け付ける", async () => {
  const { call, posting, application, step, list } = await setup()
  expect((await call(postings, { ...posting, retention_days: 3650 })).status).toBe(200)
  const first = application()
  expect((await call(applications, first)).status).toBe(200)
  const close = (closed_on: string) =>
    call(applications, step(first, { type: "rejected" }, { status: "rejected", closed_on }))
  expect((await close("9999-12-31")).status).toBe(400)
  expect((await close("9990-01-01")).status).toBe(400)
  expect((await close("9989-12-31")).status).toBe(200)
  expect(await list(applications, "?id=" + first.id)).toMatchObject([
    { closed_on: "9989-12-31", erase_due_on: "9999-12-29" },
  ])
})
