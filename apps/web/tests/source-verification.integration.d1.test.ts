import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"
import { organizationOf } from "@open-base/core/external/organization/test/organization.test-support"
import { vehicleOf } from "@open-base/core/asset/vehicle/test/vehicle.test-support"

type Json = Record<string, unknown>

const permissions = [
  "counterparty",
  "organization",
  "person",
  "bank_account",
  "vehicle",
  "license",
].flatMap((key) => [`${key}:read`, `${key}:write`])

test("外の写しは確かめた版だけに根拠と日を持ち、次の版へ引き継がず、先の日を断る", async () => {
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,person,bank-account,vehicle,license",
    permissions,
  )
  const party = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Customer",
    status: "active",
  })
  expect((await api.call("external/counterparties", party)).status).toBe(200)

  const records: [path: string, code: string, record: Json][] = [
    [
      "external/people",
      "person",
      {
        id: crypto.randomUUID(),
        expected_revision: 0,
        name: "Alex Example",
        kana: null,
        status: "active",
      },
    ],
    ["external/organizations", "organization", organizationOf({ corporate_number: null })],
    ["external/bank-accounts", "bank_account", bankAccountOf({ counterparty_id: party.id })],
    ["asset/vehicles", "vehicle", vehicleOf({ effective_on: "2020-04-01" })],
    [
      "asset/licenses",
      "license",
      {
        id: crypto.randomUUID(),
        expected_revision: 0,
        name: "Example Service",
        unit: "Standard",
        seats: 3,
        renews_on: null,
        owner_id: api.person.employeeId,
        contract: null,
        action: "register",
      },
    ],
  ]

  const verification = { evidence: "document", checked_on: "2020-02-01" }

  for (const [path, code, record] of records) {
    const save = async (body: Json) => {
      const response = await api.call(path, body)
      return { status: response.status, text: await response.text() }
    }

    expect(await save({ ...record, verification: { evidence: "document" } })).toMatchObject({
      status: 400,
    })
    expect(
      await save({ ...record, verification: { ...verification, checked_on: "2999-01-01" } }),
    ).toMatchObject({ status: 409, text: expect.stringContaining(`${code}_checked_in_future`) })

    expect(await save({ ...record, verification })).toMatchObject({ status: 200 })
    const next = { ...record, expected_revision: 1 }
    expect(
      await save(path === "asset/licenses" ? { ...next, action: "amend" } : next),
    ).toMatchObject({ status: 200 })

    const history = (await (
      await api.call(`${path}?id=${String(record.id)}&history=true`)
    ).json()) as { data: Json[] }
    expect(history.data).toMatchObject([
      { revision: 2, verification: null },
      { revision: 1, verification },
    ])
  }
})
