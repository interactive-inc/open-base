import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"

type Fields = ConstructorParameters<typeof FixedAssetChangeValue>[0]
type References = Parameters<FixedAssetEntity["change"]>[1]
type Payload = NonNullable<FixedAssetEntity["approvalPayload"]>

export const requester = crypto.randomUUID()
export const approver = crypto.randomUUID()

/** 2027年4月に供用した、耐用年数5年の定額法の備品。 */
export function assetOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Server rack",
    category: "Equipment",
    acquired_on: "2027-04-10",
    service_started_on: "2027-04-15",
    acquisition_cost_yen: 1000000,
    method: "straight_line",
    useful_life_years: 5,
    property_tax_class: "tools_furniture",
    organization_unit_id: null,
    location: { municipality: "Example City", detail: "Head office" },
    opening: null,
    correction: null,
    disposal: null,
    change: { type: "registered", application_number: null },
    reason: "Register",
    ...extra,
  }
}

export const fiscal2027 = { starts_on: "2027-04-01", ends_on: "2028-03-31" }

export function runOf(
  extra: Partial<ConstructorParameters<typeof FixedAssetRunChangeValue>[0]> = {},
) {
  return new FixedAssetRunChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    fiscal_year: fiscal2027,
    through_month: "2027-09",
    reason: "Monthly depreciation",
    ...extra,
  })
}

export const contextOf = (extra: Partial<References> = {}): References => ({
  accountId: requester,
  approval: null,
  thresholdYen: 10_000_000,
  last: null,
  smeUsedYen: 0,
  journalEntryId: null,
  ...extra,
})

/** 直前の版の内容を引き継いだ次の版。 */
export function next(asset: FixedAssetEntity, extra: Partial<Fields>): Fields {
  return { ...asset.version, expected_revision: asset.revision, ...extra }
}

/** 版を一つ足した結果。断られればその失敗を返す。 */
export function changed(
  previous: FixedAssetEntity | null,
  fields: Fields,
  context: References = contextOf(),
) {
  const command = new FixedAssetChangeValue(fields)

  return previous ? previous.change(command, context) : FixedAssetEntity.open(command, context)
}

/** 版を順に足す。失敗すれば例外にする。 */
export function recorded(
  previous: FixedAssetEntity | null,
  fields: Fields,
  context: References = contextOf(),
) {
  const entity = changed(previous, fields, context)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: Payload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? requester
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-04-21T00:00:00Z"),
    procedureKey: "fixed_asset_review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(body),
    lastTaskKey: "review",
    lastTaskRound: 1,
  } as unknown as SystemProposalView
  const decider = options.decider ?? approver
  return {
    proposal,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: decider,
        representedAccountId: decider,
      },
    ],
  }
}

/** `submissionFor` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalFor(
  body: Payload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "fixed_asset_review@1",
    author: options.author ?? requester,
    submittedAt: "2027-04-20T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
