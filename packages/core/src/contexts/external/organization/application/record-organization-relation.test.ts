import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"
import { expect, test } from "vitest"
import { RecordOrganizationRelation } from "@open-base/core/external/organization/application/record-organization-relation"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import { OrganizationRelationEntity } from "@open-base/core/external/organization/domain/entities/organization-relation.entity"
import { relationOf } from "@open-base/core/external/organization/test/organization.test-support"

type Fields = ReturnType<typeof relationOf>

const relation = relationOf()

const entityOf = (fields: Fields) =>
  new OrganizationRelationEntity({ version: new OrganizationRelationChangeValue(fields) })

/** 記録のある組織の識別子と、保存済みの版を持つ偽物。`asked` には有無を確かめた組織が順に並ぶ。 */
function fake(
  state: { replay?: Fields; latest?: Fields; known?: string[]; isOverlapping?: boolean } = {},
) {
  const saved: OrganizationRelationEntity[] = []
  const asked: string[] = []
  const known = state.known ?? [relation.from_organization_id, relation.to_organization_id]
  const run = (values: Partial<Fields> = {}) =>
    new RecordOrganizationRelation(unitContext, {
      organizationsRepository: repositoryFake(OrganizationRepository, {
        exists: async (id: string) => {
          asked.push(id)
          return known.includes(id)
        },
      }),
      relationsRepository: repositoryFake(OrganizationRelationRepository, {
        load: async () => ({
          replay: state.replay ? entityOf(state.replay) : null,
          latest: state.latest ? entityOf(state.latest) : null,
        }),
        isOverlapping: async () => state.isOverlapping ?? false,
        save: async (entity: OrganizationRelationEntity) => {
          saved.push(entity)
          return { id: entity.id, revision: entity.revision }
        },
      }),
    }).execute({ ...relation, ...values, key: "key" })
  return { run, saved, asked }
}

test("最初の版では二つの組織が記録されていることを確かめ、無い側を示す", async () => {
  const { run, saved, asked } = fake()
  expect(await run()).toEqual({ id: relation.id, revision: 1 })
  expect(asked).toEqual([relation.from_organization_id, relation.to_organization_id])
  expect(saved.map((entity) => entity.version)).toEqual([
    new OrganizationRelationChangeValue(relation),
  ])

  for (const [known, code] of [
    [[relation.to_organization_id], "organization_relation_from_unavailable"],
    [[relation.from_organization_id], "organization_relation_to_unavailable"],
  ] as const) {
    const missing = fake({ known: [...known] })
    const refused = await missing.run()
    expect(refused).toBeInstanceOf(ConflictError)
    expect(refused).toMatchObject({ code })
    expect(missing.saved).toEqual([])
  }
})

test("後の版では組織を確かめ直さず、期間の重なりだけを確かめる", async () => {
  const ended = { expected_revision: 1, ends_on: "2028-04-01" }
  const { run, asked } = fake({ latest: relation, known: [] })
  expect(await run(ended)).toEqual({ id: relation.id, revision: 2 })
  expect(asked).toEqual([])

  const overlapping = fake({ latest: relation, isOverlapping: true })
  expect(await overlapping.run(ended)).toMatchObject({ code: "organization_relation_overlap" })
  expect(await overlapping.run({ expected_revision: 1, kind: "parent_of" })).toMatchObject({
    code: "organization_relation_subject_fixed",
  })
  expect(overlapping.saved).toEqual([])
})

test("同じ冪等キーの再送は、組織や重なりを確かめる前に保存済みの版を返す", async () => {
  const { run, saved } = fake({ replay: relation, known: [], isOverlapping: true })
  expect(await run()).toEqual({ id: relation.id, revision: 1 })
  expect(await run({ note: "Changed" })).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
