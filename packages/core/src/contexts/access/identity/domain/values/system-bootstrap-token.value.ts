type Props = Readonly<{ value: string }>
/** 公開例示値や短い値をbootstrap credentialとして受理しない。 */
export class SystemBootstrapTokenValue {
  readonly #value: string

  private constructor(props: Props) {
    this.#value = props.value
    Object.freeze(this)
  }

  static create(token: string | undefined): SystemBootstrapTokenValue | null {
    if (token === undefined || token.length < 16) {
      return null
    }

    const normalized = token.toLowerCase()

    if (
      normalized.includes("change-me") ||
      normalized.includes("changeme") ||
      normalized.includes("example") ||
      normalized.includes("placeholder")
    ) {
      return null
    }

    return new SystemBootstrapTokenValue({ value: token })
  }

  /** SHA-256で固定長化し、入力長や先頭不一致で早期終了せず、受け取った値と比べる。 */
  async matches(given: string): Promise<boolean> {
    const encoder = new TextEncoder()

    const expected = new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(this.#value)),
    )

    const actual = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(given)))

    const difference = expected.reduce(
      (current, byte, index) => current | (byte ^ (actual[index] ?? 0)),
      expected.length ^ actual.length,
    )

    return difference === 0
  }
}
