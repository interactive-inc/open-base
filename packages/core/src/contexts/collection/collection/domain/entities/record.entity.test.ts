import { expect, test } from "vitest"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"
import { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"

const terms = {
  id: "loans",
  label: "貸出",
  access: "self",
  ownerField: "borrower",
  fields: [
    { id: "borrower", label: "借り手", kind: "employee", required: true, visibility: "owner" },
    {
      id: "book",
      label: "蔵書",
      kind: "record",
      target: "books",
      unique: "active",
      required: true,
      visibility: "members",
    },
    { id: "due", label: "期限", kind: "date", required: true, visibility: "owner" },
  ],
}

const definition = CollectionDefinitionValue.parse(terms)!
const values = { book: "b1", due: "2030-02-28" }
const create = (input: unknown) => {
  const values = RecordValuesValue.parse(input)

  return (
    values &&
    RecordEntity.create({ definition, recordId: "l1", values, employeeId: "e1", manager: false })
  )
}
test("本人の従業員IDを固定し偽装や未定義項目を拒否する", () => {
  expect(create(values)?.owner).toBe("e1")
  for (const invalid of [
    { borrower: "e2" },
    { book: ["b1"] },
    { due: "2030-02-29" },
    { unknown: true },
  ]) {
    expect(create({ ...values, ...invalid })).toBeNull()
  }
})
test("所有者の公開と重複した項目を拒否する", () => {
  const [owner, ...others] = terms.fields
  for (const fields of [
    [{ ...owner, visibility: "members" }, ...others],
    [owner, owner, ...others],
  ]) {
    expect(CollectionDefinitionValue.parse({ ...terms, fields })).toBeNull()
  }
})
