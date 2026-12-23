import { generateOpaqueToken } from "@open-base/core/lib/crypto/generate-opaque-token"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Props = Readonly<{ value: string }>

/**
 * 機械credential、step-up grant、パスキー招待のraw secret。
 * 発行した相手に一度だけ渡し、保存と照合にはSHA-256だけを使う。
 */
export class SystemSecretValue {
  readonly #value: string

  /** 照合のために受け取った値。形式の違う値もhashにでき、保存したhashと一致しない。 */
  constructor(props: Props) {
    this.#value = props.value
    Object.freeze(this)
  }

  static generate(): SystemSecretValue | Error {
    try {
      return new SystemSecretValue({ value: generateOpaqueToken() })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to generate System secret")
    }
  }

  /** `generate` が作る形か。違えば保存した値と一致しないので、DBを引かずに断れる。 */
  get isWellFormed(): boolean {
    return /^[0-9a-f]{64}$/.test(this.#value)
  }

  async hash(): Promise<string | Error> {
    try {
      return await toSha256Hex(this.#value)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to hash System secret")
    }
  }

  toString(): string {
    return this.#value
  }
}
