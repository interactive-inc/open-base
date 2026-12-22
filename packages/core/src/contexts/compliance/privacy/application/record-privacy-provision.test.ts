import { NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import { expect, test } from "vitest"
import { RecordPrivacyProvision } from "@open-base/core/compliance/privacy/application/record-privacy-provision"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import type { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import {
  personId,
  provisionOf,
  today,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("記録の版は相手と本人を確かめ、計算した保存の期限を返す", async () => {
  const saved: PrivacyProvisionEntity[] = []
  const context = {
    provisionsRepository: repositoryFake(PrivacyProvisionRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (provision: PrivacyProvisionEntity) => {
        saved.push(provision)
        return { id: provision.id, revision: 1 }
      },
    }),
  }
  const known = {
    isKnownOrganization: repositoryFake(IsKnownOrganization, { execute: async () => true }),
    isKnownPerson: repositoryFake(IsKnownPerson, { execute: async () => true }),
  }
  const provision = provisionOf({
    recording_method: "contract",
    contract_reference: "Service agreement",
  })
  expect(
    await new RecordPrivacyProvision(unitContext, {
      ...context,
      ...known,
    }).execute({ ...provision, today, areSubjectEmployeesKnown: true, key: "key" }),
  ).toEqual({ id: provision.id, revision: 1, retain_until: "2028-04-01" })
  expect(
    failureOf(
      await new RecordPrivacyProvision(unitContext, {
        ...context,
        ...known,
        isKnownOrganization: repositoryFake(IsKnownOrganization, { execute: async () => false }),
      }).execute({ ...provisionOf(), today, areSubjectEmployeesKnown: true, key: "key" }),
    ),
  ).toEqual([NotFoundError, "organization_not_found"])
  expect(
    failureOf(
      await new RecordPrivacyProvision(unitContext, {
        ...context,
        ...known,
        isKnownPerson: repositoryFake(IsKnownPerson, { execute: async () => false }),
      }).execute({
        ...provisionOf({ subjects: [{ type: "person", person_id: personId }] }),
        today,
        areSubjectEmployeesKnown: true,
        key: "key",
      }),
    ),
  ).toEqual([NotFoundError, "person_not_found"])
  expect(
    failureOf(
      await new RecordPrivacyProvision(unitContext, { ...context, ...known }).execute({
        ...provisionOf(),
        today,
        areSubjectEmployeesKnown: false,
        key: "key",
      }),
    ),
  ).toEqual([NotFoundError, "employee_not_found"])
  expect(saved).toHaveLength(1)
})
