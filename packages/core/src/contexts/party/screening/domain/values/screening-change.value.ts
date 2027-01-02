import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  subject: { type: "organization" | "person"; id: string }
  status: "requested" | "completed" | "cancelled"
  result: "clear" | "concern" | null
  checked_on: string | null
  valid_until: string | null
  method: string | null
  note: string | null
  reason: string
}>

const id = z.uuid().lowercase()

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    subject: z.strictObject({ type: z.enum(["organization", "person"]), id }),
    status: z.enum(["requested", "completed", "cancelled"]),
    result: z.enum(["clear", "concern"]).nullable(),
    checked_on: z.iso.date().nullable(),
    valid_until: z.iso.date().nullable(),
    /** 一覧に一行で出すので、200字まで。 */
    method: z.string().trim().min(1).max(200).nullable(),
    note: z.string().trim().min(1).nullable(),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((screening) => ScreeningChangeValue.isConsistent(screening), "inconsistent screening")

/**
 * 取引前の確認の一つの版。社外の組織か人物（`subject`）について、確認を頼んだ（requested）、確認した（completed）、取り消した
 * （cancelled）のどれかの状態を持つ。確認した版だけが、結果、確認した日、いつまで有効か、確かめた方法を持つ。結果は、懸念が
 * 見つからなかった（clear）か、見つかった（concern）のどちらかで、取引してよいかは表さない。
 */
export class ScreeningChangeValue {
  readonly id
  readonly expected_revision
  readonly subject
  readonly status
  readonly result
  readonly checked_on
  readonly valid_until
  readonly method
  readonly note
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.subject = value.subject
    this.status = value.status
    this.result = value.result
    this.checked_on = value.checked_on
    this.valid_until = value.valid_until
    this.method = value.method
    this.note = value.note
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ScreeningChangeValue) {
    return sameJson(this, other)
  }

  /** 確認した日が、渡した日より後か。確認した日を持たない版は偽。 */
  isCheckedAfter(day: string) {
    return this.checked_on !== null && this.checked_on > day
  }

  /**
   * 確認した版が結果と確認した日を持ち、ほかの版が結果の項目を一つも持たないか。確認した版では、有効の終わりが確認した日より
   * 前でないことも確かめる。
   */
  static isConsistent(
    this: void,
    screening: Pick<Props, "status" | "result" | "checked_on" | "valid_until" | "method">,
  ) {
    if (screening.status !== "completed") {
      return (
        screening.result === null &&
        screening.checked_on === null &&
        screening.valid_until === null &&
        screening.method === null
      )
    }

    return (
      screening.result !== null &&
      screening.checked_on !== null &&
      (screening.valid_until === null || screening.valid_until >= screening.checked_on)
    )
  }
}
