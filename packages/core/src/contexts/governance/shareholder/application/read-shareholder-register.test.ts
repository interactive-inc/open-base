import { expect, test } from "vitest"
import { readShareholderRegister } from "@open-base/core/governance/shareholder/application/read-shareholder-register"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

function fake() {
  const common = shareClassOf()
  const alice = shareholderOf()
  const acme = shareholderOf({ kind: "corporation", name: "Example Holdings" })
  const register = registerOf({
    classes: [[common]],
    shareholders: [[alice], [acme]],
    movements: [
      movementOf("issuance", "2020-04-01", [
        lineOf(alice.id, common.id, 600),
        lineOf(acme.id, common.id, 400),
      ]),
    ],
  })
  const disclosed: Array<{ records: unknown; personal: boolean }> = []
  const context = {
    classes: { readAll: async () => register.classes },
    shareholders: {
      readAll: async () => register.shareholders,
      disclose: async (
        records: ReadonlyArray<{ id: string; revision: number }>,
        personal: boolean,
      ) => {
        disclosed.push({ records, personal })
      },
    },
    movements: { readAll: async () => register.movements },
  }
  return { context, disclosed, alice, acme }
}

test("個人の株主の氏名と住所は権限が無ければ返さず、返す記載の識別子と版を返す前に監査に渡す", async () => {
  const { context, disclosed, alice, acme } = fake()
  const withheld = await readShareholderRegister(context, "2021-01-01", false)
  const individual = withheld.shareholders.find((row) => row.id === alice.id)
  expect(individual).toMatchObject({ withheld: true, holdings: [{ shares: 600 }] })
  expect(individual).not.toHaveProperty("name")
  expect(withheld.shareholders.find((row) => row.id === acme.id)).toMatchObject({
    name: "Example Holdings",
    withheld: false,
  })
  expect(disclosed).toEqual([
    {
      records: expect.arrayContaining([
        { id: alice.id, revision: 1 },
        { id: acme.id, revision: 1 },
      ]),
      personal: false,
    },
  ])
  const revealed = await readShareholderRegister(context, "2021-01-01", true)
  expect(revealed.shareholders.find((row) => row.id === alice.id)).toMatchObject({
    name: "Example Person",
    address: "1-1 Example Town",
  })
  expect(disclosed[1]?.personal).toBe(true)
})
