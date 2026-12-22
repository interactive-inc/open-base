import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  phase: "before" | "after"
  driver_employee_id: string
  checker_employee_id: string
  vehicle_id: string
  checked_at: string
  observation: { method: "in_person" | "video" | "voice" | "other"; note: string | null }
  detector: { detector_id: string; result: "present" | "absent" } | null
  instruction: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
}>

export class AlcoholCheckChangeValue {
  readonly id
  readonly expected_revision
  readonly phase
  readonly driver_employee_id
  readonly checker_employee_id
  readonly vehicle_id
  readonly checked_at
  readonly observation
  readonly detector
  readonly instruction
  readonly recorded_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = AlcoholCheckChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.phase = value.phase
    this.driver_employee_id = value.driver_employee_id
    this.checker_employee_id = value.checker_employee_id
    this.vehicle_id = value.vehicle_id
    this.checked_at = value.checked_at
    this.observation = value.observation
    this.detector = value.detector
    this.instruction = value.instruction
    this.recorded_on = value.recorded_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly id = z.uuid().lowercase()

  private static readonly revision = z.number().int().min(0).max(2147483646)

  private static readonly date = z.iso.date()

  private static readonly instant = z.iso.datetime({ offset: true })

  private static readonly text = (max: number) => z.string().trim().min(1).max(max)

  /** 運転の前（施行規則9条の10第6号の運転しようとする運転者）と後（運転を終了した運転者）。 */
  static readonly ALCOHOL_CHECK_PHASES = ["before", "after"] as const

  /**
   * 目視等による確認の方法。対面、映像と音声で顔色や声を確かめる方法、音声だけの方法、その他。対面でないときの
   * 具体的な方法は `note` に書く。
   */
  static readonly ALCOHOL_OBSERVATION_METHODS = ["in_person", "video", "voice", "other"] as const

  /** アルコール検知器が示した結果。検知器の表示のまま持ち、運転してよいかは判定しない。 */
  static readonly ALCOHOL_DETECTOR_RESULTS = ["present", "absent"] as const

  /**
   * 酒気帯びの有無の確認の版（施行規則9条の10第6号、第7号）。運転者と確認した人はCompanyの従業員の識別子、車両は
   * 社用車の台帳の識別子で指す。目視等の確認と、検知器を用いた確認の結果を書いたまま持つ。検知器を用いなかったときは
   * `detector` を null にして、その事実を残す。指示した内容は `instruction` に書く。段階と運転者は最初の版から変えない。
   */
  static readonly schema = z.strictObject({
    id: AlcoholCheckChangeValue.id,
    expected_revision: AlcoholCheckChangeValue.revision,
    phase: z.enum(AlcoholCheckChangeValue.ALCOHOL_CHECK_PHASES),
    driver_employee_id: AlcoholCheckChangeValue.id,
    checker_employee_id: AlcoholCheckChangeValue.id,
    vehicle_id: AlcoholCheckChangeValue.id,
    checked_at: AlcoholCheckChangeValue.instant,
    observation: z.strictObject({
      method: z.enum(AlcoholCheckChangeValue.ALCOHOL_OBSERVATION_METHODS),
      note: AlcoholCheckChangeValue.text(1000).nullable(),
    }),
    detector: z
      .strictObject({
        detector_id: AlcoholCheckChangeValue.id,
        result: z.enum(AlcoholCheckChangeValue.ALCOHOL_DETECTOR_RESULTS),
      })
      .nullable(),
    instruction: AlcoholCheckChangeValue.text(1000).nullable(),
    recorded_on: AlcoholCheckChangeValue.date,
    status: z.enum(["recorded", "voided"]),
    reason: AlcoholCheckChangeValue.text(1000).nullable(),
  })
}
