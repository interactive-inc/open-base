import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import { expect, test } from "vitest"
import { ReadShareholderRegister } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-register"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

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
    classesRepository: repositoryFake(ShareClassRepository, {
      readAll: async () => register.classes,
    }),
    shareholdersRepository: repositoryFake(ShareholderRepository, {
      readAll: async () => register.shareholders,
      disclose: async (
        records: ReadonlyArray<{ id: string; revision: number }>,
        personal: boolean,
      ) => {
        disclosed.push({ records, personal })
      },
    }),
    movementsRepository: repositoryFake(ShareholderMovementRepository, {
      readAll: async () => register.movements,
    }),
  }
  return { context, disclosed, alice, acme }
}

test("個人の株主の氏名と住所は権限が無ければ返さず、返す記載の識別子と版を返す前に監査に渡す", async () => {
  const { context, disclosed, alice, acme } = fake()
  const withheld = await new ReadShareholderRegister(unitContext, context).execute({
    asOf: "2021-01-01",
    personal: false,
  })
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
  const revealed = await new ReadShareholderRegister(unitContext, context).execute({
    asOf: "2021-01-01",
    personal: true,
  })
  expect(revealed.shareholders.find((row) => row.id === alice.id)).toMatchObject({
    name: "Example Person",
    address: "1-1 Example Town",
  })
  expect(disclosed[1]?.personal).toBe(true)
})
