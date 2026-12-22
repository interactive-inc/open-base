import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import {
  provisionOf,
  today,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("保存の期限は記録の作り方と最後の提供の日から計算する", () => {
  const each = PrivacyProvisionEntity.change(null, provisionOf(), today)
  expect(each).toMatchObject({ retainUntil: "2030-04-01" })
  const contract = PrivacyProvisionEntity.change(
    null,
    provisionOf({
      recording_method: "contract",
      contract_reference: "Service agreement 2027",
      first_provided_on: "2027-01-01",
      last_provided_on: "2027-03-31",
    }),
    today,
  )
  expect(contract).toMatchObject({ retainUntil: "2028-03-31" })
  const bulk = PrivacyProvisionEntity.change(
    null,
    provisionOf({ recording_method: "bulk", first_provided_on: "2027-01-01" }),
    today,
  )
  expect(bulk).toMatchObject({ retainUntil: "2030-04-01" })
})

test("記録の作り方と根拠、受領の確認が法の記録事項に合わなければ拒む", () => {
  expect(
    failureOf(
      PrivacyProvisionEntity.change(null, provisionOf({ first_provided_on: "2027-03-01" }), today),
    ),
  ).toEqual([ConflictError, "privacy_provision_dates_invalid"])
  expect(
    failureOf(
      PrivacyProvisionEntity.change(
        null,
        provisionOf({ last_provided_on: "2027-05-01", first_provided_on: "2027-05-01" }),
        today,
      ),
    ),
  ).toEqual([ConflictError, "privacy_provision_in_future"])
  expect(
    failureOf(
      PrivacyProvisionEntity.change(null, provisionOf({ recording_method: "contract" }), today),
    ),
  ).toEqual([ConflictError, "privacy_provision_method_invalid"])
  expect(
    failureOf(
      PrivacyProvisionEntity.change(
        null,
        provisionOf({
          recording_method: "contract",
          contract_reference: "Agreement",
          legal_basis: "opt_out",
        }),
        today,
      ),
    ),
  ).toEqual([ConflictError, "privacy_provision_method_invalid"])
  expect(
    failureOf(
      PrivacyProvisionEntity.change(
        null,
        provisionOf({ recording_method: "bulk", legal_basis: "opt_out" }),
        today,
      ),
    ),
  ).toEqual([ConflictError, "privacy_provision_method_invalid"])
  expect(
    failureOf(PrivacyProvisionEntity.change(null, provisionOf({ direction: "received" }), today)),
  ).toEqual([ConflictError, "privacy_provision_acquisition_invalid"])
  const received = provisionOf({
    direction: "received",
    acquisition: { method: "document", description: "Collected with consent at an event" },
  })
  expect(PrivacyProvisionEntity.change(null, received, today)).toBeInstanceOf(
    PrivacyProvisionEntity,
  )
  expect(
    failureOf(PrivacyProvisionEntity.change(null, { ...received, legal_basis: "opt_out" }, today)),
  ).toEqual([ConflictError, "privacy_provision_acquisition_invalid"])
  expect(
    PrivacyProvisionEntity.change(
      null,
      { ...received, legal_basis: "opt_out", opt_out_published: true },
      today,
    ),
  ).toBeInstanceOf(PrivacyProvisionEntity)
})

test("向きは最初の版から変えない", () => {
  const first = PrivacyProvisionEntity.change(null, provisionOf(), today)
  if (first instanceof ApplicationError) {
    throw first
  }
  const stored = recordOf(first)
  expect(
    failureOf(
      PrivacyProvisionEntity.change(
        stored,
        {
          ...provisionOf({
            id: stored.id,
            expected_revision: 1,
            direction: "received",
            acquisition: { method: "declaration", description: "Declared" },
          }),
        },
        today,
      ),
    ),
  ).toEqual([ConflictError, "privacy_provision_direction_fixed"])
  const { retain_until: _, ...command } = stored
  expect(
    failureOf(PrivacyProvisionEntity.change(stored, { ...command, expected_revision: 2 }, today)),
  ).toEqual([ConflictError, "privacy_provision_revision_conflict"])
})

function recordOf(entity: PrivacyProvisionEntity) {
  return {
    id: entity.id,
    expected_revision: entity.baseRevision,
    direction: entity.direction,
    counterparty: entity.counterparty,
    counterparty_representative: entity.counterpartyRepresentative,
    country: entity.country,
    subjects: entity.subjects,
    data_items: entity.dataItems,
    legal_basis: entity.legalBasis,
    recording_method: entity.recordingMethod,
    contract_reference: entity.contractReference,
    first_provided_on: entity.firstProvidedOn,
    last_provided_on: entity.lastProvidedOn,
    acquisition: entity.acquisition,
    opt_out_published: entity.optOutPublished,
    reason: entity.reason,
    retain_until: entity.retainUntil,
  }
}
