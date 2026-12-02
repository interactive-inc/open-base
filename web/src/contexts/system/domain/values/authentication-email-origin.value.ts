import { SystemIdentityIssuerValue } from "@system/domain/values/identity/system-identity-issuer.value"

/** 認証メールはHTTPSを使い、既存のloopback開発環境だけHTTPを許可する。 */
export class AuthenticationEmailOriginValue {
  readonly #origin: string

  constructor(origin: string) {
    const url = new URL(origin)

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new TypeError("Authentication email origin must use HTTP or HTTPS")
    }

    if (!new SystemIdentityIssuerValue(url).isSecure) {
      url.protocol = "https:"
    }

    this.#origin = url.origin
    Object.freeze(this)
  }

  toString(): string {
    return this.#origin
  }
}
