import type { $brand } from "zod"
import { InvalidSystemProposalError } from "@open-base/core/approval/workflow/domain/errors"

type Props = Readonly<{ value: string }>

/** 手続きを版が変わっても同じものとして指すキー。小文字の英字で始まる100字までの語で、`device.register` のような操作の名前も使える。 */
export class ProcedureKeyValue {
  private static readonly maxLength = 100

  private static readonly pattern = /^[a-z][a-z0-9_.:-]*$/

  readonly value: string & $brand<"ProcedureKey">

  constructor(props: Props) {
    if (!ProcedureKeyValue.isValid(props.value)) {
      throw new InvalidSystemProposalError("invalid_shape")
    }

    this.value = props.value
    Object.freeze(this)
  }

  static isValid(value: unknown): value is ProcedureKeyValue["value"] {
    return (
      typeof value === "string" &&
      value.length <= ProcedureKeyValue.maxLength &&
      ProcedureKeyValue.pattern.test(value)
    )
  }
}
