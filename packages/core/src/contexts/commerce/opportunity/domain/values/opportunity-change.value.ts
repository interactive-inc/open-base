import { z } from "zod"
import { hasUniqueKeys, sameJson } from "@open-base/core/lib/utils"
import type { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  customer_id: string | null
  stage_id: string
  close_on: string | null
  amount_yen: number | null
  partial_won_yen?: number | null | undefined
  owner_employee_id: string | null
  organization_unit_id: string | null
  stakeholders: ReadonlyArray<Readonly<{ person_id: string; role: string | null }>>
  lead_id?: string | null | undefined
  campaign_id?: string | null | undefined
  opened_on?: string | null | undefined
  description?: string | null | undefined
  status?: "active" | "cancelled" | undefined
  loss_reason?: string | undefined
  reason?: string | undefined
}>

/** 会社の従業員と組織の単位のIDの形に合わせる。UUIDとは限らない。 */
const workforceId = z.string().regex(/^\S{1,128}$/)

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z.string().trim().min(1).max(200),
  customer_id: z.uuid().nullable(),
  /** 今いる段階。 */
  stage_id: z.uuid().lowercase(),
  /** 総額のうち、既に決まった円の額。進行中のみ。省略時は引き継ぎ、null で解除する。 */
  partial_won_yen: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  /** 進行中の商談では受注か失注になる見込みの日、終わった商談ではその日。 */
  close_on: z.iso.date().nullable(),
  /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階の確度を掛けて数える。 */
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  /** 担当の従業員。 */
  owner_employee_id: workforceId.nullable(),
  /** 担当の部署。担当の従業員の所属とは別に持ち、従業員が異動しても変わらない。 */
  organization_unit_id: workforceId.nullable(),
  /** 商談に関わる社外の人物。先頭が主な相手で、役割は名前の横に一行で出すため200字までにする。 */
  stakeholders: z
    .array(
      z.strictObject({
        person_id: z.uuid().lowercase(),
        role: z.string().trim().min(1).max(200).nullable(),
      }),
    )
    .refine((items) => OpportunityChangeValue.hasDistinctPeople(items), "duplicate stakeholder"),
  /** 元になったリード。省いた版は前の版のものを引き継ぎ、null で外す。 */
  lead_id: z.uuid().lowercase().nullable().optional(),
  /** きっかけになったキャンペーン。省いた版は前の版のものを引き継ぎ、null で外す。 */
  campaign_id: z.uuid().lowercase().nullable().optional(),
  /** 商談が始まった日。省いた版は前の版のものを引き継ぎ、null で外す。 */
  opened_on: z.iso.date().nullable().optional(),
  /** 商談の説明。省いた版は前の版のものを引き継ぎ、null で外す。 */
  description: z.string().trim().min(1).nullable().optional(),
  /** `cancelled` は、間違えて作ったなどの理由で取り消した商談。省いた版は前の版の状態のままにする。 */
  status: z.enum(["active", "cancelled"]).optional(),
  /** 失注の理由。失注の段階のときだけ書ける。 */
  loss_reason: z.string().trim().min(1).optional(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})

/** 利用者が送る商談の一つの版。段階の終わりの種類で決まる規則は、商談の `OpportunityEntity` が確かめる。 */
export class OpportunityChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly customer_id
  readonly stage_id
  readonly close_on
  readonly amount_yen
  readonly partial_won_yen
  readonly owner_employee_id
  readonly organization_unit_id
  readonly stakeholders
  readonly lead_id
  readonly campaign_id
  readonly opened_on
  readonly description
  readonly status
  readonly loss_reason
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.customer_id = value.customer_id
    this.stage_id = value.stage_id
    this.close_on = value.close_on
    this.amount_yen = value.amount_yen
    this.partial_won_yen = value.partial_won_yen
    this.owner_employee_id = value.owner_employee_id
    this.organization_unit_id = value.organization_unit_id
    this.stakeholders = value.stakeholders
    this.lead_id = value.lead_id
    this.campaign_id = value.campaign_id
    this.opened_on = value.opened_on
    this.description = value.description
    this.status = value.status
    this.loss_reason = value.loss_reason
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /**
   * 取引先が利用中かを確かめる版か。取引先を決めるときと、失注でない段階へ移すときと、失注でない商談を取り消しから戻すときに
   * 確かめる。
   */
  needsActiveCustomer(previous: OpportunityChangeValue | null, stage: OpportunityStageChangeValue) {
    if (this.customer_id === null) {
      return false
    }

    return (
      this.customer_id !== previous?.customer_id ||
      (stage.outcome !== "lost" &&
        (this.stage_id !== previous.stage_id ||
          (this.status === "active" && previous.status === "cancelled")))
    )
  }

  /** 前の版と違う従業員を担当にするか。担当にする版だけで、在籍を確かめる。 */
  changesOwner(previous: OpportunityChangeValue | null) {
    return this.owner_employee_id !== null && this.owner_employee_id !== previous?.owner_employee_id
  }

  /** 前の版と違う部署を担当にするか。担当にする版だけで、今日ある部署かを確かめる。 */
  changesOrganizationUnit(previous: OpportunityChangeValue | null) {
    return (
      this.organization_unit_id !== null &&
      this.organization_unit_id !== previous?.organization_unit_id
    )
  }

  /** 省いた項目に、前の版のものを引き継ぐ。前の版が無ければ、どれも持たない、取り消していない商談にする。 */
  carriedFrom(previous: OpportunityChangeValue | null) {
    return new OpportunityChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      customer_id: this.customer_id,
      stage_id: this.stage_id,
      close_on: this.close_on,
      amount_yen: this.amount_yen,
      partial_won_yen:
        this.partial_won_yen === undefined
          ? previous?.partial_won_yen
          : (this.partial_won_yen ?? undefined),
      owner_employee_id: this.owner_employee_id,
      organization_unit_id: this.organization_unit_id,
      stakeholders: this.stakeholders,
      lead_id: this.lead_id === undefined ? (previous?.lead_id ?? null) : this.lead_id,
      campaign_id:
        this.campaign_id === undefined ? (previous?.campaign_id ?? null) : this.campaign_id,
      opened_on: this.opened_on === undefined ? (previous?.opened_on ?? null) : this.opened_on,
      description:
        this.description === undefined ? (previous?.description ?? null) : this.description,
      status: this.status ?? previous?.status ?? "active",
      loss_reason: this.loss_reason,
      reason: this.reason,
    })
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OpportunityChangeValue) {
    return sameJson(this, other)
  }

  /** 同じ人物を二度入れていないか。 */
  static hasDistinctPeople(this: void, stakeholders: ReadonlyArray<{ person_id: string }>) {
    return hasUniqueKeys(stakeholders, (item) => item.person_id)
  }
}
