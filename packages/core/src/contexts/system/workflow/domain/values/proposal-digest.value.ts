import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import {
  type ProposalDigest,
  proposalDigestSchema,
} from "@open-base/core/system/workflow/lib/system-case-reference"

type Props = Readonly<{ value: ProposalDigest }>

/** canonical proposal JSONと一対一に対応する、変更不能なSHA-256 digest。 */
export class ProposalDigestValue {
  readonly #value: ProposalDigest

  private constructor(props: Props) {
    this.#value = props.value
    Object.freeze(this)
  }

  static async create(
    canonicalJson: CanonicalSystemJsonValue,
  ): Promise<ProposalDigestValue | InvalidSystemProposalError> {
    const bytes = new TextEncoder().encode(canonicalJson.toString())
    const digest = await crypto.subtle.digest("SHA-256", bytes)

    const hexadecimal = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")

    const parsed = proposalDigestSchema.safeParse(hexadecimal)

    return parsed.success
      ? new ProposalDigestValue({ value: parsed.data })
      : new InvalidSystemProposalError("invalid_shape")
  }

  toString(): ProposalDigest {
    return this.#value
  }
}
