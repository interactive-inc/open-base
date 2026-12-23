import { z } from "zod"

const schema = z.enum(["checkup", "interview", "stress_check_round", "stress_check_result"])

type Props = Readonly<{ value: z.infer<typeof schema> }>

/** 健康の記録の種類。担当者は受け持つ範囲の種類の記録だけを読み書きする。 */
export class HealthRecordTypeValue {
  readonly value

  constructor(props: Props) {
    this.value = schema.parse(props.value)
    Object.freeze(this)
  }

  /** この種類の記録を受け持つ範囲。ストレスチェックの実施と個人の結果は、同じ範囲で受け持つ。 */
  get scope() {
    if (this.value === "stress_check_round" || this.value === "stress_check_result") {
      return "stress_check"
    }

    return this.value
  }
}
