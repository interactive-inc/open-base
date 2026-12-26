import { expect, test } from "vitest"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"

const id = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"

test("種類は文字の形だけを確かめ、種類と識別子が同じときだけ同じ記録とみなす", () => {
  const link = new FileLinkValue({ type: "opportunity", id })
  expect(link.equals(new FileLinkValue({ type: "opportunity", id }))).toBe(true)
  expect(link.equals(new FileLinkValue({ type: "lead", id }))).toBe(false)
  expect(link.equals(new FileLinkValue({ type: "opportunity", id: crypto.randomUUID() }))).toBe(
    false,
  )
  // どの種類に付けられるかは入口が決める。
  expect(new FileLinkValue({ type: "work_item", id }).type).toBe("work_item")
})

test("形の違う種類と、UUIDでない識別子は作れない", () => {
  for (const props of [
    { type: "", id },
    { type: "Opportunity", id },
    { type: "opportunity:1", id },
    { type: "opportunity", id: "1" },
    { type: "opportunity", id: id.toUpperCase() },
  ]) {
    expect(() => new FileLinkValue(props)).toThrow()
  }
})
