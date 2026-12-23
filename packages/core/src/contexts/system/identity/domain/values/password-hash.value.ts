type Props = Readonly<{ value: string }>

type HashParameters = Readonly<{
  iterations: number
  salt: Uint8Array<ArrayBuffer>
  hash: Uint8Array<ArrayBuffer>
}>

/**
 * 保存するpassword hash。`pbkdf2$sha256$<反復回数>$<salt>$<hash>` の形で、pepperは含めない。
 * 保存済みの文字列はどんな値でも持てる。読めない形の値は、どのpasswordとも一致しない。
 */
export class PasswordHashValue {
  private static readonly ITERATIONS = 100_000
  /** 保存した値の反復回数をそのまま計算すると、壊れた行一つでCPUを使い切る。 */
  private static readonly MAX_ITERATIONS = 2_000_000
  private static readonly SALT_BYTES = 16
  private static readonly HASH_BYTES = 32

  readonly value

  constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  /**
   * Account列挙のtiming side-channelを抑えるため、未知のIdentityでも実credentialと同じ
   * PBKDF2検証costを必ず支払う。値は資格情報ではない。
   */
  static decoy(): PasswordHashValue {
    return new PasswordHashValue({
      value:
        "pbkdf2$sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    })
  }

  /** pepper適用後のpasswordをPBKDF2でhash化する。 */
  static async derive(password: string, pepper: string): Promise<PasswordHashValue> {
    const salt = crypto.getRandomValues(new Uint8Array(PasswordHashValue.SALT_BYTES))

    const hash = await PasswordHashValue.deriveBytes(password, pepper, {
      salt,
      iterations: PasswordHashValue.ITERATIONS,
    })

    return new PasswordHashValue({
      value: `pbkdf2$sha256$${PasswordHashValue.ITERATIONS}$${PasswordHashValue.encode(salt)}$${PasswordHashValue.encode(hash)}`,
    })
  }

  private static async deriveBytes(
    password: string,
    pepper: string,
    parameters: Pick<HashParameters, "salt" | "iterations">,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const encoder = new TextEncoder()

    const pepperKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(pepper),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    )

    const pepperedPassword = new Uint8Array(
      await crypto.subtle.sign("HMAC", pepperKey, encoder.encode(password)),
    )

    const baseKey = await crypto.subtle.importKey(
      "raw",
      pepperedPassword,
      { name: "PBKDF2" },
      false,
      ["deriveBits"],
    )

    return new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: parameters.salt,
          iterations: parameters.iterations,
        },
        baseKey,
        PasswordHashValue.HASH_BYTES * 8,
      ),
    )
  }

  private static encode(bytes: Uint8Array<ArrayBuffer>): string {
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
  }

  private static decode(encoded: string): Uint8Array<ArrayBuffer> | null {
    try {
      return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    } catch {
      return null
    }
  }

  /** 保存済みの値が現行parameterで再hashを要するか。読めない形も作り直す。 */
  get needsRehash(): boolean {
    const parameters = this.parameters()

    return parameters === null || parameters.iterations < PasswordHashValue.ITERATIONS
  }

  /** 一定時間比較で検証する。 */
  async verify(password: string, pepper: string): Promise<boolean> {
    const parameters = this.parameters()

    if (parameters === null) {
      return false
    }

    const actual = await PasswordHashValue.deriveBytes(password, pepper, parameters)

    const difference = actual.reduce(
      (current, byte, index) => current | (byte ^ (parameters.hash[index] ?? 0)),
      actual.length ^ parameters.hash.length,
    )

    return difference === 0
  }

  private parameters(): HashParameters | null {
    const parts = this.value.split("$")

    if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== "sha256") {
      return null
    }

    const iterations = Number.parseInt(parts[2] ?? "", 10)

    if (
      !Number.isFinite(iterations) ||
      iterations <= 0 ||
      iterations > PasswordHashValue.MAX_ITERATIONS
    ) {
      return null
    }

    const salt = PasswordHashValue.decode(parts[3] ?? "")
    const hash = PasswordHashValue.decode(parts[4] ?? "")

    if (
      salt === null ||
      hash === null ||
      salt.length !== PasswordHashValue.SALT_BYTES ||
      hash.length !== PasswordHashValue.HASH_BYTES
    ) {
      return null
    }

    return { iterations, salt, hash }
  }
}
