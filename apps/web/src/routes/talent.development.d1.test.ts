import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

async function team() {
  const { fixture, call, role, db } = await employedApiFixture(
    "/talent/",
    "development,meeting,survey",
    ["meeting", "development", "survey", "survey_response"].flatMap((key) => [
      key + ":read",
      key + ":write",
    ]),
    0,
  )
  for (const employee of fixture.people.slice(1)) {
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), employee.accountId, role)
      .run()
  }
  const save = async (path: string, body: unknown, index = 0, key = crypto.randomUUID()) =>
    (await call(path, body, key, undefined, undefined, fixture.people[index]!)).status
  const read = async (path: string, index = 0) => {
    const res = await call(path, undefined, undefined, undefined, undefined, fixture.people[index]!)
    expect(res.status).toBe(200)
    const data: { data: unknown[] } = await res.json()
    return data.data
  }
  const remove = async (path: string, revision: number, index = 0) =>
    (
      await call(
        `${path}?expected_revision=${revision}`,
        undefined,
        undefined,
        undefined,
        undefined,
        fixture.people[index]!,
        undefined,
        {},
        "DELETE",
      )
    ).status
  return { read, save, remove, db, people: fixture.people }
}

const first = { id: crypto.randomUUID(), expected_revision: 0, reason: "Initial" }
test("スキルと資格の自己記録、研修の修了、訂正は本人だけに公開する", async () => {
  const { read, save } = await team()
  const skill = {
    ...first,
    name: "Writing",
    kind: "skill",
    level: 2,
    action: "record",
    evidence: null,
    on: "2025-01-01",
    expires_on: null,
  }
  expect(await save("development", skill)).toBe(200)
  expect(
    await save("development", { ...skill, expected_revision: 1, action: "amend", level: 3 }, 1),
  ).toBe(409)
  expect(
    await save("development", { ...skill, expected_revision: 1, action: "amend", level: 3 }),
  ).toBe(200)
  expect(await read("development?id=" + skill.id + "&history=true", 1)).toEqual([])
  const qualification = {
    ...skill,
    id: crypto.randomUUID(),
    kind: "qualification",
    level: null,
    evidence: "Certificate",
    expires_on: "2026-01-01",
  }
  expect(await save("development", { ...qualification, evidence: null })).toBe(400)
  expect(await save("development", qualification)).toBe(200)
  const training = {
    ...skill,
    id: crypto.randomUUID(),
    kind: "training",
    level: null,
    action: "enroll",
  }
  expect(await save("development", training)).toBe(200)
  const completed = { ...training, action: "complete", expected_revision: 1 }
  expect(await save("development", completed)).toBe(409)
  expect(await save("development", { ...completed, evidence: "Completed" })).toBe(200)
  expect(await read("development?search=completed")).toMatchObject([
    { id: training.id, status: "completed" },
  ])
})
test("面談記録は当事者だけが閲覧し、作成者だけが訂正する", async () => {
  const { read, save, people } = await team()
  const meeting = {
    ...first,
    name: "Review",
    partner_id: people[1]!.employeeId,
    action: "record",
    notes: "Shared",
    follow_up: null,
    starts_at: "2025-01-01T09:00:00.000Z",
    ends_at: "2025-01-01T10:00:00.000Z",
  }
  expect(await save("meetings", { ...meeting, partner_id: people[0]!.employeeId })).toBe(409)
  expect(await save("meetings", meeting)).toBe(200)
  expect(await read("meetings", 1)).toMatchObject([{ command: { notes: "Shared" } }])
  expect(await read("meetings?id=" + meeting.id + "&history=true", 2)).toEqual([])
  const change = { ...meeting, action: "amend", expected_revision: 1, notes: "Edited" }
  expect(await save("meetings", change, 1)).toBe(409)
  expect(await save("meetings", { ...change, partner_id: people[2]!.employeeId })).toBe(409)
  expect(await save("meetings", change)).toBe(200)
})
test("公開後の設問、招待者と回答の閲覧範囲を固定し、締切後も回答を撤回できる", async () => {
  const { read, save, people } = await team()
  const draft = {
    ...first,
    action: "draft",
    name: "Feedback",
    participants: [people[1]!.employeeId, people[2]!.employeeId],
    questions: ["How?"],
    deadline: "2099-01-01T00:00:00.000Z",
  }
  expect(await save("surveys", draft)).toBe(200)
  expect(await read("surveys", 1)).toEqual([])
  const open = { ...draft, action: "open", expected_revision: 1 }
  expect(await save("surveys", { ...open, questions: ["Other"] })).toBe(409)
  expect(await save("surveys", open)).toBe(200)
  const visible = await read("surveys", 1)
  expect(visible).toHaveLength(1)
  expect(visible[0]).not.toHaveProperty("command.participants")
  expect(await read("surveys", 3)).toEqual([])
  const answer = {
    ...first,
    id: crypto.randomUUID(),
    action: "submit",
    survey_id: draft.id,
    survey_revision: 2,
    answers: ["Good"],
  }
  expect(await save("responses", answer, 3)).toBe(409)
  expect(await save("responses", { ...answer, answers: ["a", "b"] }, 1)).toBe(409)
  const choices = [answer, { ...answer, id: crypto.randomUUID() }]
  const result = await Promise.all(choices.map((item) => save("responses", item, 1)))
  expect([...result].sort((a, b) => a - b)).toEqual([200, 409])
  const accepted = choices[result.indexOf(200)]!
  const edit = { ...accepted, action: "amend", expected_revision: 1, answers: ["Updated"] }
  expect(await save("responses", edit, 1)).toBe(200)
  const history = "responses?id=" + accepted.id + "&history=true"
  expect(await read(history, 2)).toEqual([])
  expect(await read(history)).toMatchObject([{ command: { answers: ["Updated"] } }])
  expect(await save("surveys", { ...draft, expected_revision: 2, action: "close" })).toBe(200)
  expect(await save("responses", { ...answer, id: crypto.randomUUID() }, 2)).toBe(409)
  expect(
    await save("responses", { ...edit, action: "withdraw", expected_revision: 2, answers: [] }, 1),
  ).toBe(200)
  expect(await read(history)).toEqual([])
  expect(await read(history, 1)).toHaveLength(3)
})

test("本人だけが読んだ版で育成の記録を消せ、理由は省け、消したことを監査に残す", async () => {
  const { read, save, remove, db } = await team()
  const { reason: _reason, ...withoutReason } = first
  const skill = {
    ...withoutReason,
    id: crypto.randomUUID(),
    name: "Writing",
    kind: "skill",
    level: 2,
    action: "record",
    evidence: null,
    on: "2025-01-01",
    expires_on: null,
  }
  expect(await save("development", skill)).toBe(200)
  expect(
    await save("development", { ...skill, expected_revision: 1, action: "amend", level: 3 }),
  ).toBe(200)
  const path = `development/${skill.id}`
  expect(await remove(path, 2, 1)).toBe(404)
  expect(await remove(path, 1)).toBe(409)
  expect(await remove(path, 2)).toBe(200)
  expect(await read(`development?id=${skill.id}&history=true`)).toEqual([])
  expect(await remove(path, 2)).toBe(404)
  expect(await countAuditEvents(db, "development.record.deleted", skill.id)).toBe(1)
})

test("育成台帳の変更権限が無い人は消せない", async () => {
  const { call } = await employedApiFixture("/talent/", "development", ["development:read"], 0)
  const response = await call(
    `development/${crypto.randomUUID()}?expected_revision=1`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(response.status).toBe(403)
})
