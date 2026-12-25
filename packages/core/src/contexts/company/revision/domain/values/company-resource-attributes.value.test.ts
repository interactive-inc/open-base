import { expect, test } from "vitest"
import { CompanyResourceAttributesValue } from "@open-base/core/company/revision/domain/values/company-resource-attributes.value"

type Draft = Parameters<typeof CompanyResourceAttributesValue.create>[0]

const accepts = (type: Draft["type"], fields: Draft["fields"]) =>
  CompanyResourceAttributesValue.create({ type, fields }) instanceof CompanyResourceAttributesValue

const employment = {
  employeeId: "0f14aa5e-0dc2-4bd8-a42b-ce8d40c20d34",
  employmentType: "FULL_TIME",
  status: "ACTIVE",
}

test("契約の未記録と無期を区別し、日付の半開期間を受理する", () => {
  for (const attributes of [
    employment,
    { ...employment, contractTerm: null },
    { ...employment, contractTerm: { kind: "INDEFINITE", startsOn: "2026-01-01" } },
    {
      ...employment,
      contractTerm: { kind: "FIXED_TERM", startsOn: "2026-01-01", endsBefore: "2026-01-02" },
    },
  ]) {
    expect(accepts("employment", attributes)).toBe(true)
  }
})

test("契約区分・実在日・終了境界・閉じた属性契約を検査する", () => {
  for (const contractTerm of [
    {},
    { kind: "UNKNOWN" },
    { kind: "INDEFINITE" },
    { kind: "INDEFINITE", startsOn: "2026-02-30" },
    { kind: "INDEFINITE", startsOn: "2026-01-01", endsBefore: null },
    { kind: "FIXED_TERM", startsOn: "2026-01-01" },
    { kind: "FIXED_TERM", startsOn: "2026-01-01", endsBefore: null },
    { kind: "FIXED_TERM", startsOn: "2026-01-01", endsBefore: "2026-01-01" },
    { kind: "FIXED_TERM", startsOn: "2026-01-02", endsBefore: "2026-01-01" },
    { kind: "FIXED_TERM", startsOn: "2026-01-01", endsBefore: "2026-02-30" },
    { kind: "INDEFINITE", startsOn: "2026-01-01", automaticallyTerminate: true },
  ]) {
    expect(accepts("employment", { ...employment, contractTerm })).toBe(false)
  }
})

test("取り込んだ古い版は決まりの外の雇用形態でも読み、書くときは断る", () => {
  const imported = {
    type: "employment" as const,
    fields: { ...employment, employmentType: "UNKNOWN" },
  }

  expect(CompanyResourceAttributesValue.create(imported)).toMatchObject({
    code: "invalid_resource",
  })
  expect(CompanyResourceAttributesValue.restore(imported)).toMatchObject({
    fields: { employmentType: "UNKNOWN" },
  })
  expect(
    CompanyResourceAttributesValue.restore({
      type: "employment",
      fields: { ...employment, status: "UNKNOWN" },
    }),
  ).toMatchObject({ code: "invalid_resource" })
})

for (const character of ["\n", "\t", "\u007f"]) {
  test(`保存するプロフィールは読み出しと同じ制御文字を拒否する（${JSON.stringify(character)}）`, () => {
    expect(
      accepts("person", {
        officialName: `Example${character}Person`,
      }),
    ).toBe(false)
    expect(
      accepts("person", {
        officialName: "Example Person",
        phone: `010${character}12345678`,
      }),
    ).toBe(false)
    expect(
      accepts("employee", {
        personId: "person:example",
        employeeCode: `EMP${character}001`,
      }),
    ).toBe(false)
  })
}
