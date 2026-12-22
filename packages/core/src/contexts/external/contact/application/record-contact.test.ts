import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { IsKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { expect, test } from "vitest"
import { RecordContact } from "@open-base/core/external/contact/application/record-contact"
import type { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf } from "@open-base/core/external/contact/test/contact.test-support"

function fake(
  state: {
    latest?: Readonly<ContactChangeValue>
    replay?: { snapshot: Readonly<ContactChangeValue>; revision: number }
    known?: boolean
  } = {},
) {
  const saved: ContactEntity[] = []
  const asked: unknown[] = []
  const known = async (asking: unknown) => {
    asked.push(asking)
    return state.known ?? true
  }
  const context = {
    contactsRepository: repositoryFake(ContactRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (contact: ContactEntity) => {
        saved.push(contact)
        return { id: contact.id, revision: contact.baseRevision + 1 }
      },
    }),
    isKnownPerson: repositoryFake(IsKnownPerson, {
      execute: (props) => known({ person: props.id }),
    }),
    isKnownAffiliation: repositoryFake(IsKnownAffiliation, {
      execute: (props) => known({ affiliation: props.id }),
    }),
    isKnownOrganization: repositoryFake(IsKnownOrganization, {
      execute: (props) => known({ organization: props.id }),
    }),
    readDepartmentPeriods: repositoryFake(ReadDepartmentPeriods, {
      execute: async (props) =>
        (await known({ organization: props.organizationId, department: props.id }))
          ? { revision: 1, periods: [] }
          : null,
    }),
  }
  return { context, saved, asked }
}

test("最初の版は持ち主が記録されていることを確かめる", async () => {
  const { context, asked } = fake()
  const contact = contactOf()
  expect(
    await new RecordContact(unitContext, context).execute({
      ...contact,
      key: "key",
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  expect(asked).toHaveLength(1)
  const unknown = fake({ known: false })
  const contactOwnerNotFound = await new RecordContact(unitContext, unknown.context).execute({
    ...contact,
    key: "key",
  })
  expect(contactOwnerNotFound).toBeInstanceOf(NotFoundError)
  expect(contactOwnerNotFound).toMatchObject({ code: "contact_owner_not_found" })
  expect(unknown.saved).toEqual([])
})

test("後の版は持ち主を確かめ直さない", async () => {
  const latest = contactOf()
  const { context, asked } = fake({ latest, known: false })
  expect(
    await new RecordContact(unitContext, context).execute({
      ...latest,
      expected_revision: 1,
      purpose: "billing",
      key: "key",
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(asked).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const contact = contactOf()
  // 保存の後に持ち主が消えても、再送は保存済みの版を返す。
  const { context, saved } = fake({
    replay: { snapshot: contact, revision: 1 },
    known: false,
  })
  expect(
    await new RecordContact(unitContext, context).execute({
      ...contact,
      key: "key",
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordContact(unitContext, context).execute({
    ...contact,
    purpose: "billing",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("持ち主の種類ごとに、その所有者の照会で確かめる", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  const department = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
  const cases = [
    { owner: { type: "person" as const, person_id: id }, asked: { person: id } },
    { owner: { type: "affiliation" as const, affiliation_id: id }, asked: { affiliation: id } },
    { owner: { type: "organization" as const, organization_id: id }, asked: { organization: id } },
    {
      owner: { type: "department" as const, organization_id: id, department_id: department },
      asked: { organization: id, department },
    },
  ]
  for (const item of cases) {
    const unknown = fake({ known: false })
    expect(
      await new RecordContact(unitContext, unknown.context).execute({
        ...contactOf(),
        owner: item.owner,
        key: "key",
      }),
    ).toMatchObject({ code: "contact_owner_not_found" })
    expect(unknown.asked).toEqual([item.asked])
  }
})
