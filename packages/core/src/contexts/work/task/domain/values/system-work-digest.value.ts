import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type Props = Readonly<{ digest: string }>

/** 作業の対象と内容を同じ正規化規則で固定する。 */
export class SystemWorkDigestValue {
  private readonly digest
  private constructor(props: Props) {
    this.digest = props.digest
    Object.freeze(this)
  }

  toString(): string {
    return this.digest
  }

  static async create(value: unknown): Promise<SystemWorkDigestValue | SystemWorkItemError> {
    const canonical = CanonicalSystemJsonValue.create(value)

    if (canonical instanceof Error) {
      return new SystemWorkItemError("invalid", canonical)
    }

    try {
      return new SystemWorkDigestValue({ digest: await toSha256Hex(canonical.toString()) })
    } catch (cause) {
      return new SystemWorkItemError("unavailable", cause)
    }
  }
}
