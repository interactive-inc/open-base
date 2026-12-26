import { expect, test } from "vitest"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { attachmentOf, fileOf, nextOf } from "@open-base/core/knowledge/file/test/file.test-support"

test("最初の版だけが、重ならない付け先を一つ以上持つ", () => {
  const file = fileOf()
  const link = file.links[0]!
  expect(new FileChangeValue(file).revision).toBe(1)
  expect(new FileChangeValue(nextOf(file)).revision).toBe(2)
  for (const invalid of [
    { ...file, links: [] },
    { ...file, links: [link, { ...link }] },
    nextOf(file, { links: [link] }),
  ]) {
    expect(() => new FileChangeValue(invalid)).toThrow()
  }
})

test("題名は前後の空白を除き、空と、ファイル名に使える長さを超えるものは作れない", () => {
  expect(new FileChangeValue(fileOf({ name: " Proposal " })).name).toBe("Proposal")
  expect(new FileChangeValue(fileOf({ name: "a".repeat(255) })).name).toHaveLength(255)
  for (const name of ["", "  ", "a".repeat(256)]) {
    expect(() => new FileChangeValue(fileOf({ name }))).toThrow()
  }
})

test("添付の控えが一つでも違えば、同じ添付とみなさない", () => {
  const file = fileOf()
  const saved = new FileChangeValue(file)
  expect(new FileChangeValue(nextOf(file, { name: "Other" })).hasSameAttachment(saved)).toBe(true)
  for (const changed of [
    attachmentOf("a"),
    { sha256: "b".repeat(64) },
    { file_name: "other.pdf" },
    { content_type: "text/plain" },
    { byte_size: 1 },
  ]) {
    expect(new FileChangeValue(nextOf(file, changed)).hasSameAttachment(saved)).toBe(false)
  }
})

test("付け先まで同じ依頼だけを、同じ依頼とみなす", () => {
  const file = fileOf()
  const saved = new FileChangeValue(file)
  expect(new FileChangeValue({ ...file }).equals(saved)).toBe(true)
  expect(
    new FileChangeValue({ ...file, links: [{ ...file.links[0]!, type: "lead" }] }).equals(saved),
  ).toBe(false)
})
