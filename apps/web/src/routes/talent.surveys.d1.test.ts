import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

const surveys = "talent/surveys"
const responses = "talent/responses"

test("招待された人だけが公開中の調査に答え、締めた後も保存した回答の再送は同じ版を返す", async () => {
  const { call, db, role, fixture, person } = await employedApiFixture(
    "/",
    "survey",
    ["survey:read", "survey:write", "survey_response:read", "survey_response:write"],
    0,
  )
  const member = fixture.people[1]!
  const outsider = fixture.people[2]!
  for (const item of [member, outsider]) {
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), item.accountId, role)
      .run()
  }
  const as = (who: typeof person, path: string, body: unknown, key?: string) =>
    call(path, body, key, undefined, undefined, who)
  const survey = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Pulse",
    action: "draft",
    questions: ["How are you?", "Why?"],
    participants: [member.employeeId],
    deadline: "2099-01-01T00:00:00.000Z",
  }
  const answer = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    survey_id: survey.id,
    survey_revision: 2,
    action: "submit",
    answers: ["Fine", "Help"],
  }
  const refused = async (who: typeof person, path: string, body: unknown, code: string) => {
    const response = await as(who, path, body)
    expect(response.status).toBe(409)
    expect(await response.text()).toContain(code)
  }

  await refused(
    person,
    surveys,
    { ...survey, participants: [crypto.randomUUID()] },
    "participant_unavailable",
  )
  expect((await as(person, surveys, survey)).status).toBe(200)
  await refused(member, responses, { ...answer, survey_revision: 1 }, "survey_closed")
  expect(
    (await as(person, surveys, { ...survey, expected_revision: 1, action: "open" })).status,
  ).toBe(200)
  await refused(outsider, responses, answer, "survey_unavailable")
  await refused(member, responses, { ...answer, survey_revision: 1 }, "stale_survey_revision")
  await refused(member, responses, { ...answer, answers: ["Fine"] }, "survey_answers_incomplete")
  const sample = "１２３４－５６７８－９０１８"
  const unsafe = { ...answer, answers: ["Fine", sample] }
  const refusedNumber = async (body: unknown) => {
    const result = await as(member, responses, body)
    expect(result.status).toBe(400)
    expect(await result.text()).not.toContain(sample)
  }
  await refusedNumber(unsafe)
  const key = crypto.randomUUID()
  expect((await as(member, responses, answer, key)).status).toBe(200)
  await refusedNumber({ ...unsafe, expected_revision: 1, action: "amend" })
  const history = await as(member, responses + "?id=" + answer.id + "&history=true", undefined)
  expect(await history.json()).toMatchObject({ data: [{ command: { answers: answer.answers } }] })
  expect(
    (await as(person, surveys, { ...survey, expected_revision: 2, action: "close" })).status,
  ).toBe(200)

  const resent = await as(member, responses, answer, key)
  expect(resent.status).toBe(200)
  expect(await resent.json()).toMatchObject({ id: answer.id, revision: 1 })
  await refused(
    member,
    responses,
    { ...answer, expected_revision: 1, action: "amend", answers: ["Good", "Team"] },
    "survey_closed",
  )
})
