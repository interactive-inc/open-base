import { expect, test } from "vitest"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import { provisionOf, today } from "@open-base/core/compliance/privacy/domain/privacy.test-support"

test("保存の期限は記録の作り方と最後の提供の日から計算する", () => {
  const each = PrivacyProvisionEntity.change(null, provisionOf(), today)
  expect(each).toMatchObject({ snapshot: { retain_until: "2030-04-01" } })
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
  expect(contract).toMatchObject({ snapshot: { retain_until: "2028-03-31" } })
  const bulk = PrivacyProvisionEntity.change(
    null,
    provisionOf({ recording_method: "bulk", first_provided_on: "2027-01-01" }),
    today,
  )
  expect(bulk).toMatchObject({ snapshot: { retain_until: "2030-04-01" } })
})

test("記録の作り方と根拠、受領の確認が法の記録事項に合わなければ拒む", () => {
  expect(
    PrivacyProvisionEntity.change(null, provisionOf({ first_provided_on: "2027-03-01" }), today),
  ).toBe("privacy_provision_dates_invalid")
  expect(
    PrivacyProvisionEntity.change(
      null,
      provisionOf({ last_provided_on: "2027-05-01", first_provided_on: "2027-05-01" }),
      today,
    ),
  ).toBe("privacy_provision_in_future")
  expect(
    PrivacyProvisionEntity.change(null, provisionOf({ recording_method: "contract" }), today),
  ).toBe("privacy_provision_method_invalid")
  expect(
    PrivacyProvisionEntity.change(
      null,
      provisionOf({
        recording_method: "contract",
        contract_reference: "Agreement",
        legal_basis: "opt_out",
      }),
      today,
    ),
  ).toBe("privacy_provision_method_invalid")
  expect(
    PrivacyProvisionEntity.change(
      null,
      provisionOf({ recording_method: "bulk", legal_basis: "opt_out" }),
      today,
    ),
  ).toBe("privacy_provision_method_invalid")
  expect(PrivacyProvisionEntity.change(null, provisionOf({ direction: "received" }), today)).toBe(
    "privacy_provision_acquisition_invalid",
  )
  const received = provisionOf({
    direction: "received",
    acquisition: { method: "document", description: "Collected with consent at an event" },
  })
  expect(PrivacyProvisionEntity.change(null, received, today)).toBeInstanceOf(
    PrivacyProvisionEntity,
  )
  expect(PrivacyProvisionEntity.change(null, { ...received, legal_basis: "opt_out" }, today)).toBe(
    "privacy_provision_acquisition_invalid",
  )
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
  if (typeof first === "string") throw new Error(first)
  const stored = first.snapshot
  expect(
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
  ).toBe("privacy_provision_direction_fixed")
  const { retain_until: _, ...command } = stored
  expect(PrivacyProvisionEntity.change(stored, { ...command, expected_revision: 2 }, today)).toBe(
    "privacy_provision_revision_conflict",
  )
})
