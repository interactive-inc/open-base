import { contractFields } from "@open-base/core/commerce/contract/lib/contract-fields"
import { z } from "zod"

type ContractFields = Props
type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  reference: string | null
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  counterparty_role: "customer" | "supplier" | "partner"
  kind:
    | "other"
    | "sale"
    | "contracting"
    | "quasi_mandate"
    | "dispatch"
    | "license"
    | "lease"
    | "nondisclosure"
    | "master"
  consumer: boolean
  formation: "electronic" | "paper"
  concluded_on: string
  starts_on: string
  ends_on: string | null
  renewal:
    | { type: "none" }
    | { type: "automatic"; term_months: number; notice_days: number }
    | { type: "negotiated"; notice_days: number }
  termination_notice_days: number | null
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
      }
    | { method: "unit"; currency: string; unit_minor: number; unit: string }
  pricing_note: string | null
  obligations: { party: "self" | "counterparty"; description: string; due_on: string | null }[]
  terms: string
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "active" | "terminated" | "voided"
  termination: {
    notified_on: string
    terminated_on: string
    initiated_by: "self" | "counterparty" | "mutual"
  } | null
  change:
    | { type: "concluded" }
    | { type: "amended"; agreed_on: string; effective_on: string }
    | { type: "renewed"; decided_on: string }
    | { type: "corrected" }
    | { type: "terminated" }
    | { type: "voided" }
  reason: string
}>
export type ContractCommand = Props
export type ContractDocument = {
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
}

export class ContractChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly reference
  readonly counterparty_id
  readonly counterparty_revision
  readonly counterparty_name
  readonly counterparty_role
  readonly kind
  readonly consumer
  readonly formation
  readonly concluded_on
  readonly starts_on
  readonly ends_on
  readonly renewal
  readonly termination_notice_days
  readonly pricing
  readonly pricing_note
  readonly obligations
  readonly terms
  readonly documents
  readonly status
  readonly termination
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = ContractChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.reference = value.reference
    this.counterparty_id = value.counterparty_id
    this.counterparty_revision = value.counterparty_revision
    this.counterparty_name = value.counterparty_name
    this.counterparty_role = value.counterparty_role
    this.kind = value.kind
    this.consumer = value.consumer
    this.formation = value.formation
    this.concluded_on = value.concluded_on
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.renewal = value.renewal
    this.termination_notice_days = value.termination_notice_days
    this.pricing = value.pricing
    this.pricing_note = value.pricing_note
    this.obligations = value.obligations
    this.terms = value.terms
    this.documents = value.documents
    this.status = value.status
    this.termination = value.termination
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: contractFields.text,
    reference: z.string().trim().min(1).max(100).nullable(),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: contractFields.text,
    counterparty_role: z.enum(["customer", "supplier", "partner"]),
    kind: z.enum([
      "sale",
      "contracting",
      "quasi_mandate",
      "dispatch",
      "license",
      "lease",
      "nondisclosure",
      "master",
      "other",
    ]),
    consumer: z.boolean(),
    formation: z.enum(["electronic", "paper"]),
    concluded_on: contractFields.date,
    starts_on: contractFields.date,
    ends_on: contractFields.date.nullable(),
    renewal: contractFields.renewal,
    termination_notice_days: contractFields.days.nullable(),
    pricing: contractFields.pricing,
    pricing_note: contractFields.note.nullable(),
    obligations: z.array(contractFields.obligation).max(50),
    terms: z.string().trim().min(1).max(4000),
    documents: z.array(contractFields.documentSchema).max(50),
    status: z.enum(["active", "terminated", "voided"]),
    termination: contractFields.termination.nullable(),
    change: contractFields.change,
    reason: contractFields.note,
  })

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `ContractEntity` が持つ。 */
  static isConsistent(this: void, contract: ContractFields) {
    const ids = contract.documents.map((document) => document.attachment_id)

    const status = {
      concluded: ["active"],
      amended: ["active"],
      renewed: ["active"],
      corrected: ["active", "terminated"],
      terminated: ["terminated"],
      voided: ["voided"],
    }[contract.change.type]

    return (
      (contract.ends_on === null || contract.starts_on <= contract.ends_on) &&
      (contract.renewal.type === "none" || contract.ends_on !== null) &&
      new Set(ids).size === ids.length &&
      status.includes(contract.status) &&
      (contract.status !== "active" || contract.termination === null) &&
      (contract.status !== "terminated" || contract.termination !== null)
    )
  }

  static readonly schema = ContractChangeValue.fieldsSchema.refine(
    ContractChangeValue.isConsistent,
    "inconsistent contract",
  )
}
