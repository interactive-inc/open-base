import { InvalidSystemCliIdentityRedirectUriError } from "@open-base/core/system/identity/domain/errors"
import { SystemIdentityIssuerValue } from "@open-base/core/system/identity/domain/values/identity/system-identity-issuer.value"

type Props = Readonly<{ value: string }>

/** 検証済みAPI originから導出したCLI callback URL。 */
export class SystemCliIdentityRedirectUriValue {
  readonly #value: string

  private constructor(props: Props) {
    this.#value = props.value
    Object.freeze(this)
  }

  static create(
    apiOrigin: string,
  ): SystemCliIdentityRedirectUriValue | InvalidSystemCliIdentityRedirectUriError {
    try {
      const origin = new URL(apiOrigin)

      if (
        !new SystemIdentityIssuerValue({ issuer: origin }).isSecure ||
        origin.username !== "" ||
        origin.password !== "" ||
        origin.pathname !== "/" ||
        origin.search !== "" ||
        origin.hash !== ""
      ) {
        return new InvalidSystemCliIdentityRedirectUriError()
      }

      return new SystemCliIdentityRedirectUriValue({
        value: new URL("/system/cli-authorization-callback", origin.origin).toString(),
      })
    } catch {
      return new InvalidSystemCliIdentityRedirectUriError()
    }
  }

  toString(): string {
    return this.#value
  }
}
