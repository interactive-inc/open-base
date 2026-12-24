import type { $brand } from "zod"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"

type Props = Readonly<{ value: string }>

/** 判断の対象や資格の根拠を、後から差し替えられないように固定する SHA-256 の要約値。 */
export class ProposalDigestValue {
  private static readonly pattern = /^[a-f0-9]{64}$/

  readonly value: string & $brand<"ProposalDigest">

  constructor(props: Props) {
    if (!ProposalDigestValue.isValid(props.value)) {
      throw new InvalidSystemProposalError("invalid_shape")
    }

    this.value = props.value
    Object.freeze(this)
  }

  static isValid(value: unknown): value is ProposalDigestValue["value"] {
    return typeof value === "string" && ProposalDigestValue.pattern.test(value)
  }

  static async create(canonicalJson: CanonicalSystemJsonValue): Promise<ProposalDigestValue> {
    const bytes = new TextEncoder().encode(canonicalJson.toString())
    const digest = await crypto.subtle.digest("SHA-256", bytes)

    const hexadecimal = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")

    return new ProposalDigestValue({ value: hexadecimal })
  }

  /**
   * 提案の一つの版の要約値。本文に加えて、系列、版、手続きの版、出した人にも結びつけるので、本文が同じでも
   * 版ごとに違う値になり、読んだ版と違う版を判断できない。本文のキーの順は値を変えない。
   */
  static async ofVersion(
    props: Readonly<{
      seriesId: string
      version: number
      procedureKey: string
      procedureRevision: number
      createdByAccountId: string
      body: unknown
    }>,
  ): Promise<ProposalDigestValue | InvalidSystemProposalError> {
    const identity = CanonicalSystemJsonValue.create({
      seriesId: props.seriesId,
      version: props.version,
      procedureKey: props.procedureKey,
      procedureRevision: props.procedureRevision,
      createdByAccountId: props.createdByAccountId,
      body: props.body,
    })

    return identity instanceof Error ? identity : ProposalDigestValue.create(identity)
  }
}
