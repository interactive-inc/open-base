import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { OrganizationRelationEntity } from "@open-base/core/external/organization/domain/entities/organization-relation.entity"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import { relationOf } from "@open-base/core/external/organization/test/organization.test-support"

const versionOf = (extra: Parameters<typeof relationOf>[0]) =>
  new OrganizationRelationChangeValue(relationOf(extra))

test("最初の版は0の次だけを受け付け、期間とメモは次の版で直せる", () => {
  expect(OrganizationRelationEntity.open(versionOf({ expected_revision: 1 }))).toMatchObject({
    code: "organization_relation_revision_conflict",
  })
  const first = new OrganizationRelationEntity({ version: versionOf({}) })
  const ended = versionOf({ expected_revision: 1, ends_on: "2028-04-01", note: "Left" })
  expect(first.change(ended)).toMatchObject({ revision: 2, version: ended })
  expect(first.change(versionOf({ expected_revision: 2 }))).toMatchObject({
    code: "organization_relation_revision_conflict",
  })
})

test("二つの組織と種類は最初の版から変えない", () => {
  const { from_organization_id, to_organization_id } = relationOf()
  const first = new OrganizationRelationEntity({ version: versionOf({}) })
  for (const extra of [
    { from_organization_id: crypto.randomUUID() },
    { to_organization_id: crypto.randomUUID() },
    { from_organization_id: to_organization_id, to_organization_id: from_organization_id },
    { kind: "parent_of" as const },
    { id: crypto.randomUUID() },
  ]) {
    const refused = first.change(versionOf({ expected_revision: 1, ...extra }))
    expect(refused).toBeInstanceOf(ConflictError)
    expect(refused).toMatchObject({ code: "organization_relation_subject_fixed" })
  }
})
