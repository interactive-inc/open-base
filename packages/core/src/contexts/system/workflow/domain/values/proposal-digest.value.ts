import type { $brand } from "zod"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import type { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"

type Props = Readonly<{ value: string }>

/** canonical proposal JSONと一対一に対応する、変更不能なSHA-256 digest。 */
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
}
