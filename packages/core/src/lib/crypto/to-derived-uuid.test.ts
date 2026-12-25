import { expect, test } from "vitest"
import { z } from "zod"
import { toDerivedUuid } from "@open-base/core/lib/crypto/to-derived-uuid"

test("同じ元の並びから同じ版8のUUIDを作り、並びが違えば別のUUIDを作る", async () => {
  const id = await toDerivedUuid(["organization", "lead-1", "Example"])

  expect(z.uuid({ version: "v8" }).safeParse(id).success).toBe(true)
  expect(await toDerivedUuid(["organization", "lead-1", "Example"])).toBe(id)
  expect(await toDerivedUuid(["person", "lead-1", "Example"])).not.toBe(id)
  // 区切りの位置だけが違う並びも、別の元として扱う。
  expect(await toDerivedUuid(["organization", "lead-1Example"])).not.toBe(id)
  expect(await toDerivedUuid(["organization", "lead-1E", "xample"])).not.toBe(id)
})

test("使った識別子を渡すと、その次のUUIDを作る", async () => {
  const parts = ["contact", "person-1", "you@example.com"]
  const first = await toDerivedUuid(parts)
  const second = await toDerivedUuid(parts, [first])
  const third = await toDerivedUuid(parts, [second, first])

  expect(new Set([first, second, third]).size).toBe(3)
  expect(await toDerivedUuid(parts, [second])).toBe(first)
  expect(await toDerivedUuid(parts, [first])).toBe(second)
})
