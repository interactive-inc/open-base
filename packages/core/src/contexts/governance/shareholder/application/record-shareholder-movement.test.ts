import { expect, test } from "vitest"
import { recordShareholderMovement } from "@open-base/core/governance/shareholder/application/record-shareholder-movement"
import type { ShareholderMovementEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-movement.entity"
import type { ShareholderMovementCommand } from "@open-base/core/governance/shareholder/domain/shareholder-command"
import {
  lineOf,
  movementOf,
  registerOf,
  shareClassOf,
  shareholderOf,
  today,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(
  register: ReturnType<typeof registerOf>,
  state: {
    replay?: { snapshot: ShareholderMovementCommand; revision: number }
    existing?: ShareholderMovementCommand
  } = {},
) {
  const saved: Array<{ movement: ShareholderMovementEntity; references: readonly unknown[] }> = []
  const context = {
    movements: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      readAll: async () => register.movements,
      requireCount: (count: number) => guardOf(`count:${count}`),
      save: async (
        movement: ShareholderMovementEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ movement, references })
        return { id: movement.snapshot.id, revision: 1 }
      },
    },
    classes: { readAll: async () => register.classes },
    shareholders: { readAll: async () => register.shareholders },
  }
  return { context, saved }
}

const preparation = { today, decidedByHuman: true, certificatesIssued: false }

test("読んだ異動の数を保存と同じバッチで確かめて記録する", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const issuance = movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)])
  const { context, saved } = fake(registerOf({ classes: [[common]], shareholders: [[alice]] }))
  expect(await recordShareholderMovement(context, issuance, "key", preparation)).toEqual({
    id: issuance.id,
    revision: 1,
  })
  expect(saved.map((item) => item.references)).toEqual([[{ name: "count:0" }]])
})

test("同じ冪等キーの再送は記録済みの異動を返し、内容が違えば拒否し、同じ識別子の異動は足さない", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const issuance = movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 1000)])
  const register = registerOf({ classes: [[common]], shareholders: [[alice]] })
  const replayed = fake(register, { replay: { snapshot: issuance, revision: 1 } })
  expect(await recordShareholderMovement(replayed.context, issuance, "key", preparation)).toEqual({
    id: issuance.id,
    revision: 1,
  })
  expect(
    await recordShareholderMovement(
      replayed.context,
      { ...issuance, note: "Other" },
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  const existing = fake(register, { existing: issuance })
  expect(await recordShareholderMovement(existing.context, issuance, "other", preparation)).toBe(
    "shareholder_movement_exists",
  )
  expect([...replayed.saved, ...existing.saved]).toEqual([])
})

test("負の持株と種類の合計の不一致は保存しない", async () => {
  const common = shareClassOf()
  const alice = shareholderOf()
  const { context, saved } = fake(registerOf({ classes: [[common]], shareholders: [[alice]] }))
  expect(
    await recordShareholderMovement(
      context,
      movementOf("issuance", "2020-04-01", [lineOf(alice.id, common.id, 10)]),
      "key",
      preparation,
    ),
  ).toBe("shareholder_class_total_mismatch")
  expect(saved).toEqual([])
})
