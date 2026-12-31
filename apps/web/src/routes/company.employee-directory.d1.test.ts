import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

test("従業員の名簿で従業員と操作したアカウントを照合できる", async () => {
  const { call, person, fixture, db } = await employedApiFixture("/", "", ["employee:read"])
  const path = "company/employee-directory"
  const directory = await call(path)
  expect(await directory.json()).toMatchObject({
    data: expect.arrayContaining([
      expect.objectContaining({ id: person.employeeId, account_id: person.accountId }),
    ]),
  })
  const other = fixture.people.find((entry) => entry.accountId !== person.accountId)!
  await db
    .prepare("UPDATE system_role_bindings SET revoked_at=created_at WHERE account_id=?")
    .bind(other.accountId)
    .run()
  expect((await call(path, undefined, undefined, undefined, undefined, other)).status).toBe(403)
})
