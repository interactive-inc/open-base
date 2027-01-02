type Props = Readonly<{ issuer: URL }>
/** 本番issuerはHTTPS、ローカル開発だけloopback HTTPを許可する。 */
export class SystemIdentityIssuerValue {
  readonly #issuer: URL

  constructor(props: Props) {
    this.#issuer = new URL(props.issuer.toString())
    Object.freeze(this.#issuer)
    Object.freeze(this)
  }

  get isSecure(): boolean {
    if (this.#issuer.protocol === "https:") {
      return true
    }

    return (
      this.#issuer.protocol === "http:" &&
      (this.#issuer.hostname === "localhost" ||
        this.#issuer.hostname === "127.0.0.1" ||
        this.#issuer.hostname === "[::1]")
    )
  }

  /** 発行元をオリジンだけで指定するときは、認証情報や追加のパスを許さない。 */
  get isSecureOrigin(): boolean {
    return (
      this.isSecure &&
      this.#issuer.username === "" &&
      this.#issuer.password === "" &&
      this.#issuer.pathname === "/" &&
      this.#issuer.search === "" &&
      this.#issuer.hash === ""
    )
  }
}
