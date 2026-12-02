/** IPv6の同一/64を一つの接続元として数え、不正な表記は共通の匿名枠へまとめる。 */
export class AuthenticationAttemptIpValue {
  readonly #value: string

  constructor(ip: string | null) {
    this.#value = AuthenticationAttemptIpValue.normalize(ip)
    Object.freeze(this)
  }

  toString(): string {
    return this.#value
  }

  private static normalize(ip: string | null): string {
    if (ip === null || ip === "") return "anonymous"

    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
      const octets = ip.split(".").map(Number)
      if (octets.some((octet) => octet > 255)) return "anonymous"
      return octets.join(".")
    }

    if (!/^[\da-f:.]+$/i.test(ip) || !ip.includes(":")) return "anonymous"

    try {
      const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1)
      return AuthenticationAttemptIpValue.prefix(canonical)
    } catch {
      return "anonymous"
    }
  }

  private static prefix(canonical: string): string {
    const compressed = canonical.split("::")
    const left = compressed[0]?.split(":").filter(Boolean) ?? []
    const right = compressed[1]?.split(":").filter(Boolean) ?? []
    const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right]
    const numbers = groups.map((group) => Number.parseInt(group, 16))

    if (numbers.slice(0, 5).every((group) => group === 0) && numbers[5] === 65535) {
      const high = numbers[6] ?? 0
      const low = numbers[7] ?? 0
      return [high >> 8, high & 255, low >> 8, low & 255].join(".")
    }

    return `${numbers
      .slice(0, 4)
      .map((group) => group.toString(16))
      .join(":")}::/64`
  }
}
