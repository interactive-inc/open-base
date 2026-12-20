import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const employee = z.uuid().lowercase()

/** 一つの契約で数える席数の上限。 */
export const MAX_LICENSE_SEATS = 100000

/**
 * 参照する契約の版。契約の台帳は取引先と版で照合するので、契約の相手の取引先も持つ。
 * 契約が有効かは、登録と参照を変えるときに保存と同じバッチで確かめる。
 */
export const licenseContractSchema = z.strictObject({
  id: z.uuid().lowercase(),
  revision: z.number().int().min(1).max(2147483647),
  counterparty_id: z.uuid().lowercase(),
})
export type LicenseContract = z.infer<typeof licenseContractSchema>

/** ソフトウェアの契約の一つの版。登録、変更、終了を `action` で区別する。 */
export const licenseCommandSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  /** サービスの名前。 */
  name: z.string().trim().min(1).max(200),
  /** 契約の単位。プランの名前や、席を数える単位を書く。 */
  unit: z.string().trim().min(1).max(100),
  seats: z.number().int().min(1).max(MAX_LICENSE_SEATS),
  renews_on: date.nullable(),
  /** 契約の担当者の従業員。 */
  owner_id: employee,
  contract: licenseContractSchema.nullable(),
  action: z.enum(["register", "amend", "end"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})
export type LicenseCommand = z.infer<typeof licenseCommandSchema>

/**
 * 従業員への割当の一つの版。版0から割り当て、版1から回収する。回収した割当は変えない。
 */
export const licenseAssignmentFieldsSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  license_id: z.uuid().lowercase(),
  employee_id: employee,
  assigned_on: date,
  revoked_on: date.nullable(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})

/** 回収した日は割り当てた日より前にできない。 */
export const isOrderedAssignment = (value: { assigned_on: string; revoked_on: string | null }) =>
  value.revoked_on === null || value.assigned_on <= value.revoked_on

export const licenseAssignmentCommandSchema = licenseAssignmentFieldsSchema.refine(
  isOrderedAssignment,
  "revoked before assigned",
)
export type LicenseAssignmentCommand = z.infer<typeof licenseAssignmentCommandSchema>
