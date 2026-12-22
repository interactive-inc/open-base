import { expect } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"

export const procedure = "whistleblowing_review@1"
export const exclusions = "compliance/whistleblowing-exclusions"
export const summaries = "compliance/whistleblowing-summaries"
const managing = [
  "whistleblowing:designation:read",
  "whistleblowing:designation:write",
  "whistleblowing:notice:write",
]
export const submissions = "compliance/whistleblowing-submissions"
export const followUps = "compliance/whistleblowing-follow-ups"
export const reports = "compliance/whistleblowing-reports"
export const contents = "compliance/whistleblowing-report-contents"
export const revisions = "compliance/whistleblowing-report-revisions"
export const entries = "compliance/whistleblowing-entries"
export const accessEvents = "compliance/whistleblowing-access-events"
export const designations = "compliance/whistleblowing-designations"
export const handlers = "compliance/whistleblowing-handlers"
export const notices = "compliance/whistleblowing-notices"

export type Json = Record<string, unknown>

/** 試験のたびに作る、暗号化の鍵の一覧。実際の鍵をリポジトリに置かない。 */
export const contentKeysOf = (...ids: number[]) =>
  JSON.stringify(
    Object.fromEntries(
      (ids.length ? ids : [1]).map((id) => [
        String(id),
        btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
      ]),
    ),
  )
export type Person = Awaited<ReturnType<typeof employedApiFixture>>["fixture"]["people"][number]

export const submissionOf = (extra: Json = {}) => ({
  kind: "public_interest",
  identity: { type: "anonymous" },
  relationship: "employee",
  subject: "Invented subject",
  body: "An invented account of what happened.",
  personnel_action_ids: [],
  sensitive_information_consent: false,
  ...extra,
})

/** 通報と相談の窓口のD1試験の組み立て。4人の従業員と、指定の承認の手続きを用意する。 */
export async function setup(settings: Parameters<typeof employedApiFixture>[4] = {}) {
  // 試験の途中で鍵を替えられるよう、渡された設定の値をそのまま要求ごとに読む。
  if (!("WHISTLEBLOWING_CONTENT_KEYS" in settings)) {
    settings.WHISTLEBLOWING_CONTENT_KEYS = contentKeysOf()
  }
  const api = await employedApiFixture("/", "whistleblowing", managing, 0, settings)
  const { call, db, fixture } = api
  const now = new Date(fixture.context.env.NOW ?? Date.now())
  const [proposer, approverA, approverB, designee] = fixture.people as [
    Person,
    Person,
    Person,
    Person,
  ]
  /** 一度だけ使える再認証の許可。操作ごとに新しく作る。 */
  const stepUp = async (person: Person) => {
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
    const hash = await new SystemPrincipalSecretService().hashRawSecret(raw)
    if (hash instanceof Error) {
      throw hash
    }
    await db
      .prepare(`INSERT INTO system_step_up_grants
         (id, account_id, token_hash, method, issued_at, expires_at, last_used_at, revoked_at)
         VALUES (?1, ?2, ?3, 'password', ?4, ?5, NULL, NULL)`)
      .bind(crypto.randomUUID(), person.accountId, hash, now.getTime(), now.getTime() + 300_000)
      .run()
    return { "x-system-step-up": raw }
  }
  type Options = {
    as?: Person
    key?: string
    procedure?: string
    stepUp?: boolean
    headers?: Readonly<Record<string, string>>
  }
  const send = async (path: string, body?: unknown, options: Options = {}) => {
    const person = options.as ?? proposer
    const headers = {
      ...(options.stepUp ? await stepUp(person) : {}),
      ...options.headers,
    }
    return call(path, body, options.key, undefined, options.procedure, person, undefined, headers)
  }
  const failure = async (path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    const json = (await response.json()) as { error?: string; code?: string }
    return { status: response.status, message: json.code ?? json.error }
  }
  const ok = async <T = Json>(path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as T
  }
  const review = await prepareReview(fixture, call, "whistleblowing_review")
  /** 会社の今日。 */
  const businessDate = async () =>
    (await db
      .prepare("SELECT date(?1, '+9 hours') AS business_date")
      .bind(now.toISOString())
      .first<{ business_date: string }>())!.business_date

  /** 案、承認、指定、本人の受諾を経て担当者を指定する。 */
  const designate = async (
    person: Person,
    kinds: string[] = ["public_interest", "power_harassment"],
  ) => {
    let record: Json = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      employee_id: String(person.employeeId),
      kinds,
      status: "proposed",
      acknowledged_on: null,
      change: { type: "proposed" },
      reason: "Designated as a handler.",
    }
    await ok(designations, record, { stepUp: true })
    const advance = async (change: Json, options: Options = {}) => {
      const next = {
        ...record,
        expected_revision: (record.expected_revision as number) + 1,
        ...change,
      }
      await ok(designations, next, { stepUp: true, ...options })
      record = next
      return record
    }
    const approved = async () => {
      const listed = await ok<{ data: Array<{ approval_payload: Json }> }>(
        `${designations}?id=${record.id as string}`,
      )
      const application = await review.submit(listed.data[0]!.approval_payload)
      await review.approve(application, 1)
      await review.approve(application, 2)
      return application.id
    }
    await advance(
      {
        status: "designated",
        change: { type: "designated", application_number: await approved() },
      },
      { procedure },
    )
    const today = (
      await ok<{ data: Array<{ revision: number }> }>(`${designations}?id=${record.id as string}`)
    ).data
    expect(today[0]?.revision).toBe(2)
    return {
      id: record.id as string,
      record: () => record,
      advance,
      approved,
      today: businessDate,
      acknowledge: async () =>
        advance(
          { acknowledged_on: await businessDate(), change: { type: "acknowledged" } },
          { as: person },
        ),
    }
  }

  /** 受け付けた冪等キーごとの通報の識別子。中身は暗号化されて表から探せないので、増えた行で見分ける。 */
  const submitted = new Map<string, string>()
  const reportIds = async () =>
    new Set(
      (await db.prepare("SELECT id FROM whistleblowing_reports").all<{ id: string }>()).results.map(
        (row) => row.id,
      ),
    )
  /** 送った人の手元で確認の番号を受け取る。 */
  const submit = async (body: Json = submissionOf(), key = crypto.randomUUID()) => {
    const before = await reportIds()
    const receipt = await ok<{ follow_up_code: string; received_on: string; replayed: boolean }>(
      submissions,
      body,
      { key, as: approverA },
    )
    const id = [...(await reportIds())].find((value) => !before.has(value)) ?? submitted.get(key)
    if (id === undefined) {
      throw new Error("submitted report not found")
    }
    submitted.set(key, id)
    return { ...receipt, id, key }
  }

  const rows = async (table: string) =>
    (await db.prepare(`SELECT * FROM ${table}`).all<Json>()).results
  const count = async (table: string) =>
    (await db.prepare(`SELECT count(*) AS total FROM ${table}`).first<{ total: number }>())!.total

  return {
    ...api,
    now,
    proposer,
    approverA,
    approverB,
    designee,
    send,
    failure,
    ok,
    review,
    designate,
    submit,
    rows,
    count,
  }
}
