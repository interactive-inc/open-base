import { CompanyRevisionBatchValue } from "@open-base/core/company/revision/domain/values/company-revision-batch.value"
import { expect, test } from "vitest"

const first = {
  organizationId: "org",
  type: "employment",
  id: "first",
  revision: 2,
  state: "void" as const,
}
const replacement = { ...first, revision: 3, state: "active" as const }
const other = { ...replacement, id: "second" }
const source = { type: first.type, id: first.id, revision: 2, correctsRevision: 1 }
const target = { ...source, revision: 3 }
const resources = [first, other, replacement]
const corrections = [source, target]

test("同じ雇用の同じ原版を訂正する後続の有効な版だけで、取消を伴う更新が成立する", () => {
  const batch = new CompanyRevisionBatchValue({ resources, corrections })
  expect(batch.hasRepeatedResource).toBe(true)
  expect(batch.isConsistent(true)).toBe(true)
  expect(batch.isConsistent(false)).toBe(false)
  expect(batch.isBasicWorkforceUpdate).toBe(true)
  for (const wrong of [
    [],
    [target],
    [source],
    [source, { ...target, id: other.id }],
    [source, { ...target, correctsRevision: 2 }],
  ]) {
    const changed = new CompanyRevisionBatchValue({ resources, corrections: wrong })
    expect(changed.isConsistent(true)).toBe(true)
    expect(changed.isBasicWorkforceUpdate).toBe(false)
  }
  const reversed = new CompanyRevisionBatchValue({
    resources: [
      { ...replacement, revision: 2 },
      { ...first, revision: 3 },
    ],
    corrections,
  })
  expect(reversed.isConsistent(true)).toBe(true)
  expect(reversed.isBasicWorkforceUpdate).toBe(false)
})

test("同じ組織の連続した版に存在する訂正だけを、各版につき一度受け付ける", () => {
  for (const row of [
    { ...replacement, revision: 4 },
    { ...replacement, revision: 2 },
    { ...replacement, organizationId: "other" },
  ]) {
    expect(new CompanyRevisionBatchValue({ resources: [first, row] }).isConsistent(true)).toBe(
      false,
    )
  }
  for (const wrong of [
    [source, source],
    [{ ...source, revision: 1 }],
    [{ ...target, revision: 4 }],
    [{ ...target, revision: 2.5 }],
    [{ ...source, id: "unknown" }],
    [{ ...source, type: "person" }],
    [{ ...source, correctsRevision: 0 }],
    [{ ...source, correctsRevision: 2 }],
  ]) {
    expect(
      new CompanyRevisionBatchValue({ resources, corrections: wrong }).isConsistent(true),
    ).toBe(false)
  }
  const single = new CompanyRevisionBatchValue({ resources: [other] })
  expect(single.hasRepeatedResource).toBe(false)
  expect(single.isConsistent(false)).toBe(true)
  expect(single.isBasicWorkforceUpdate).toBe(true)
  for (const row of [
    { ...other, type: "assignment" },
    { ...other, revision: 1 },
    { ...first, type: "person" },
  ]) {
    expect(new CompanyRevisionBatchValue({ resources: [row] }).isBasicWorkforceUpdate).toBe(false)
  }
})

test("通常の変更は100件、複数版の訂正は連続なら100件を超えられる。証拠の数と各欄の上限は同じ", () => {
  const evidence = {
    context: "a".repeat(100),
    kind: "b".repeat(100),
    id: "k".repeat(512),
    version: "1".repeat(255),
  }
  const draft = {
    expectedRevision: 0,
    recordedAt: 0,
    reason: "edit",
    resources: Array.from({ length: 101 }, (_, i) => ({ ...other, revision: i + 1 })),
    evidenceReferences: Array.from({ length: 100 }, () => evidence),
  }
  expect(
    CompanyRevisionBatchValue.acceptsDetails(
      { ...draft, resources: draft.resources.slice(1) },
      false,
    ),
  ).toBe(true)
  expect(CompanyRevisionBatchValue.acceptsDetails(draft, false)).toBe(false)
  expect(CompanyRevisionBatchValue.acceptsDetails(draft, true)).toBe(true)
  expect(new CompanyRevisionBatchValue(draft).isConsistent(true)).toBe(true)
  for (const invalid of [
    { reason: " " },
    { recordedAt: -1 },
    { expectedRevision: 0.5 },
    { resources: [] },
    { evidenceReferences: [...draft.evidenceReferences, evidence] },
    ...Object.entries(evidence).map(([key, value]) => ({
      evidenceReferences: [{ ...evidence, [key]: value + "x" }],
    })),
  ]) {
    expect(CompanyRevisionBatchValue.acceptsDetails({ ...draft, ...invalid }, true)).toBe(false)
  }
})
