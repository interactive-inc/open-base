import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date()
const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 車両の種類。`automobile` は二輪の自動車以外の自動車、`large_motorcycle` は大型自動二輪車、`standard_motorcycle` は
 * 普通自動二輪車、`moped` は原動機付自転車。安全運転管理者の選任の台数の数え方（道路交通法施行規則9条の8）に使える
 * 区分だけを持ち、数えるかは判定しない。
 */
export const VEHICLE_KINDS = [
  "automobile",
  "large_motorcycle",
  "standard_motorcycle",
  "moped",
] as const

/** 会社が車両を使う根拠。所有、リース、その他（借用など）。契約の中身は持たず、参照だけを持つ。 */
export const VEHICLE_HOLDINGS = ["owned", "leased", "other"] as const

/** 状態。`in_service` は使用中、`out_of_service` は一時的に使わない、`disposed` は手放した。手放した車両に版を足さない。 */
export const VEHICLE_STATUSES = ["in_service", "out_of_service", "disposed"] as const

/** 契約や台帳の外の識別子。中身を読まず、そのまま残す。 */
export const opaqueReference = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/u, "opaque reference")

/**
 * 社用車の版。登録番号は自動車登録番号か車両番号を書いたまま持ち、形式を判定しない。種類は最初の版から変えない。
 * 自動車検査証の有効期間の満了の日と保険の満了の日は記録した日のまま持ち、切れているかで使用を止めない。
 * `effective_on` はこの版の内容が効く日。理由は省ける。書いたときは版に残す。
 */
export const vehicleSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    registration_number: text(32),
    kind: z.enum(VEHICLE_KINDS),
    name: text(200),
    capacity: z.number().int().min(1).max(200),
    home_base: text(200),
    holding: z.enum(VEHICLE_HOLDINGS),
    holding_reference: opaqueReference.nullable(),
    inspection_expires_on: date.nullable(),
    compulsory_insurance_expires_on: date.nullable(),
    voluntary_insurance_expires_on: date.nullable(),
    status: z.enum(VEHICLE_STATUSES),
    effective_on: date,
    reason: text(1000).nullable().default(null),
  })
  .refine((value) => value.holding === "owned" || value.holding_reference !== null, {
    message: "holding reference required",
    path: ["holding_reference"],
  })
export type Vehicle = z.infer<typeof vehicleSchema>
