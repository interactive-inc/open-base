import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date()
const instant = z.iso.datetime({ offset: true })
const text = (max: number) => z.string().trim().min(1).max(max)
const reference = text(200)

/** 安全運転管理者（道路交通法74条の3第1項）と副安全運転管理者（同4項）。 */
export const DRIVING_MANAGER_ROLES = ["manager", "deputy"] as const

/**
 * 安全運転管理者か副安全運転管理者の選任の版。従業員はCompanyの従業員の識別子で指し、使用の本拠を書いたまま持つ。
 * 年齢と経験の要件（施行規則9条の9）と、台数から選任が要るか（9条の8、9条の11）は判定しない。公安委員会への届出
 * （74条の3第5項）は出した日と参照だけを持つ。役割、従業員、使用の本拠は最初の版から変えない。解任は `ends_on` の
 * 版で残し、誤って記録した選任は `voided` の版で取り消す。
 */
export const drivingManagerSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    role: z.enum(DRIVING_MANAGER_ROLES),
    employee_id: id,
    home_base: text(200),
    starts_on: date,
    ends_on: date.nullable(),
    appointment_notice: z.strictObject({ notified_on: date, reference }).nullable(),
    dismissal_notice: z.strictObject({ notified_on: date, reference }).nullable(),
    status: z.enum(["designated", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.ends_on === null || value.starts_on <= value.ends_on, {
    message: "ends before start",
    path: ["ends_on"],
  })
  .refine((value) => value.dismissal_notice === null || value.ends_on !== null, {
    message: "dismissal notice without end",
    path: ["dismissal_notice"],
  })
export type DrivingManager = z.infer<typeof drivingManagerSchema>

/** 運転の前（施行規則9条の10第6号の運転しようとする運転者）と後（運転を終了した運転者）。 */
export const ALCOHOL_CHECK_PHASES = ["before", "after"] as const

/**
 * 目視等による確認の方法。対面、映像と音声で顔色や声を確かめる方法、音声だけの方法、その他。対面でないときの
 * 具体的な方法は `note` に書く。
 */
export const ALCOHOL_OBSERVATION_METHODS = ["in_person", "video", "voice", "other"] as const

/** アルコール検知器が示した結果。検知器の表示のまま持ち、運転してよいかは判定しない。 */
export const ALCOHOL_DETECTOR_RESULTS = ["present", "absent"] as const

/**
 * 酒気帯びの有無の確認の版（施行規則9条の10第6号、第7号）。運転者と確認した人はCompanyの従業員の識別子、車両は
 * 社用車の台帳の識別子で指す。目視等の確認と、検知器を用いた確認の結果を書いたまま持つ。検知器を用いなかったときは
 * `detector` を null にして、その事実を残す。指示した内容は `instruction` に書く。段階と運転者は最初の版から変えない。
 */
export const alcoholCheckSchema = z.strictObject({
  id,
  expected_revision: revision,
  phase: z.enum(ALCOHOL_CHECK_PHASES),
  driver_employee_id: id,
  checker_employee_id: id,
  vehicle_id: id,
  checked_at: instant,
  observation: z.strictObject({
    method: z.enum(ALCOHOL_OBSERVATION_METHODS),
    note: text(1000).nullable(),
  }),
  detector: z
    .strictObject({ detector_id: id, result: z.enum(ALCOHOL_DETECTOR_RESULTS) })
    .nullable(),
  instruction: text(1000).nullable(),
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})
export type AlcoholCheck = z.infer<typeof alcoholCheckSchema>

/**
 * 運転の日誌の一件（施行規則9条の10第8号）。運転者、車両、運転の開始と終了の日時、運転した距離を書いたまま持つ。
 * 距離は書かれたときだけ持つ。運転者は最初の版から変えない。
 */
export const drivingLogSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    driver_employee_id: id,
    vehicle_id: id,
    started_at: instant,
    ended_at: instant,
    distance_km: z.number().min(0).max(100000).nullable(),
    note: text(2000).nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => Date.parse(value.started_at) < Date.parse(value.ended_at), {
    message: "ends before start",
    path: ["ended_at"],
  })
export type DrivingLog = z.infer<typeof drivingLogSchema>

/**
 * アルコール検知器の版。管理のための名前と置き場所を持ち、製造者や型式は導入先が `label` に書く。使わなくなった
 * 検知器は `retired` の版で残し、それより後の版を足さない。
 */
export const alcoholDetectorSchema = z.strictObject({
  id,
  expected_revision: revision,
  label: text(100),
  home_base: text(200),
  status: z.enum(["in_use", "retired"]),
  reason: text(1000).nullable(),
})
export type AlcoholDetector = z.infer<typeof alcoholDetectorSchema>

/**
 * 検知器を常時有効に保持するための点検と手入れ（施行規則9条の10第7号）。電源や損傷の確認、酒気を帯びていない人が
 * 使って反応しないことの確認、アルコールを含む液体などで反応することの確認、修理、交換、その他。
 */
export const DETECTOR_MAINTENANCE_KINDS = [
  "operation_check",
  "negative_check",
  "positive_check",
  "repair",
  "replacement",
  "other",
] as const

/**
 * 検知器の点検と手入れの版。行った日、行った従業員、種類、結果（動いた、動かなかった）を書いたまま持つ。検知器は最初の
 * 版から変えない。
 */
export const detectorMaintenanceSchema = z.strictObject({
  id,
  expected_revision: revision,
  detector_id: id,
  performed_on: date,
  performer_employee_id: id,
  kind: z.enum(DETECTOR_MAINTENANCE_KINDS),
  result: z.enum(["working", "not_working"]),
  note: text(1000).nullable(),
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})
export type DetectorMaintenance = z.infer<typeof detectorMaintenanceSchema>
