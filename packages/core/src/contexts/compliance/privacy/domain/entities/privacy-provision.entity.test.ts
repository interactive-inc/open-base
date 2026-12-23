import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import {
  failureOf,
  provisionOf,
  savedProvisionOf,
  today,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

type Fields = ReturnType<typeof provisionOf>

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(previous: Fields | null, input: Fields, day: string) {
  const command = new PrivacyProvisionValue(input)
  return previous
    ? savedProvisionOf(previous).change(command, day)
    : PrivacyProvisionEntity.open(command, day)
}

test("保存の期限は記録の作り方と最後の提供の日から計算する", () => {
  const each = change(null, provisionOf(), today)
  expect(each).toMatchObject({ retainUntil: "2030-04-01" })
  const contract = change(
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
  const bulk = change(
    null,
    provisionOf({ recording_method: "bulk", first_provided_on: "2027-01-01" }),
    today,
  )
  expect(bulk).toMatchObject({ retainUntil: "2030-04-01" })
})

test("記録の作り方と根拠、受領の確認が法の記録事項に合わなければ拒む", () => {
  expect(failureOf(change(null, provisionOf({ first_provided_on: "2027-03-01" }), today))).toEqual([
    ConflictError,
    "privacy_provision_dates_invalid",
  ])
  expect(
    failureOf(
      change(
        null,
        provisionOf({ last_provided_on: "2027-05-01", first_provided_on: "2027-05-01" }),
        today,
      ),
    ),
  ).toEqual([ConflictError, "privacy_provision_in_future"])
  expect(failureOf(change(null, provisionOf({ recording_method: "contract" }), today))).toEqual([
    ConflictError,
    "privacy_provision_method_invalid",
  ])
  expect(
    failureOf(
      change(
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
      change(null, provisionOf({ recording_method: "bulk", legal_basis: "opt_out" }), today),
    ),
  ).toEqual([ConflictError, "privacy_provision_method_invalid"])
  expect(failureOf(change(null, provisionOf({ direction: "received" }), today))).toEqual([
    ConflictError,
    "privacy_provision_acquisition_invalid",
  ])
  const received = provisionOf({
    direction: "received",
    acquisition: { method: "document", description: "Collected with consent at an event" },
  })
  expect(change(null, received, today)).toBeInstanceOf(PrivacyProvisionEntity)
  expect(failureOf(change(null, { ...received, legal_basis: "opt_out" }, today))).toEqual([
    ConflictError,
    "privacy_provision_acquisition_invalid",
  ])
  expect(
    change(null, { ...received, legal_basis: "opt_out", opt_out_published: true }, today),
  ).toBeInstanceOf(PrivacyProvisionEntity)
})

test("向きは最初の版から変えない", () => {
  const stored = provisionOf()
  expect(
    failureOf(
      change(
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
  expect(failureOf(change(stored, { ...stored, expected_revision: 2 }, today))).toEqual([
    ConflictError,
    "privacy_provision_revision_conflict",
  ])
})
