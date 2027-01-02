import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const committees = "safety/committees"
const meetings = "safety/committees/meetings"

async function setup(permissions: string[] = ["committee:read", "committee:write"]) {
  const api = await employedApiFixture("/", "committee", permissions, 0)
  const now = new Date(api.fixture.context.env.NOW)
  /** 会社の今日。会社の時刻は日本時間。 */
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
  const save = async (path: string, body: Json, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, text: await response.text() }
  }
  const list = async (path: string) => {
    const response = await api.call(path)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as { data: Json[]; next_offset: number | null }
  }
  const remove = async (path: string, id: unknown, revision: number) => {
    const response = await api.call(
      `${path}/${String(id)}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    return { status: response.status, text: await response.text() }
  }
  return { ...api, now, today, save, list, remove }
}

test("委員会の構成と開催を記録し、委員でない人の出席と在籍していない委員を拒む", async () => {
  const api = await setup()
  const { save, list, call, today, fixture } = api
  const chair = (await addMigratedEmployee(api)).employeeId
  const [, member, outsider] = fixture.people.map((item) => item.employeeId)
  const committee = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "safety_and_health",
    name: "Example committee",
    workplace: "Head office",
    members: [
      { employee_id: chair, seat: "chair", recommended: false },
      { employee_id: member, seat: "other", recommended: true },
    ],
    status: "active",
    reason: null as string | null,
  }
  expect(
    await save(committees, {
      ...committee,
      members: [
        ...committee.members,
        { employee_id: crypto.randomUUID(), seat: "other", recommended: true },
      ],
    }),
  ).toMatchObject({ status: 404, text: expect.stringContaining("employee_not_found") })
  expect(await save(committees, committee)).toMatchObject({ status: 200 })
  const meeting = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    committee_id: committee.id,
    held_on: "2024-05-01",
    recorded_on: today,
    attendee_employee_ids: [chair],
    opinions_and_measures: "Keep the aisles clear.",
    important_matters: null,
    minutes: null,
    notice: null,
    status: "recorded",
    reason: null,
  }
  expect(await save(meetings, { ...meeting, attendee_employee_ids: [outsider] })).toMatchObject({
    status: 409,
    text: expect.stringContaining("committee_attendee_not_member"),
  })
  expect(await save(meetings, meeting)).toMatchObject({ status: 200 })
  const listed = (await list(`${meetings}?committee_id=${committee.id}`)).data
  expect(listed).toMatchObject([{ id: meeting.id, revision: 1 }])
  expect(listed[0]?.retain_until).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  const dissolved = { ...committee, expected_revision: 1, status: "dissolved", reason: "Merged" }
  expect((await save(committees, dissolved)).status).toBe(200)
  expect((await save(meetings, { ...meeting, id: crypto.randomUUID() })).status).toBe(404)
  expect((await list(`${committees}?id=${committee.id}&history=true`)).data).toHaveLength(2)
  expect((await call(committees, undefined, undefined, "none")).status).toBe(404)
})

test("参照だけの人は委員会を書けない", async () => {
  const { call } = await setup(["committee:read"])
  expect((await call(committees)).status).toBe(200)
  expect((await call(committees, {})).status).toBe(400)
  const { save } = await setup([])
  expect((await save(`${committees}?limit=1`, {})).status).toBe(400)
})
