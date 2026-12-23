type Props = Readonly<{ kind: string; parts: ReadonlyArray<string | number> }>

/**
 * 同じ入力から毎回同じになる Company の ID。再送や投影の再計算が同じ行を指すために使う。
 * 入力を NUL で連結した SHA-256 の先頭 122 bit から、RFC 9562 の version 8 の UUID を作る。
 * 最初の要素は ID の種類とし、種類の違う ID が同じ値にならないようにする。
 */
export class CompanyIdValue {
  private static readonly ROUND_CONSTANTS = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ])

  readonly id: string

  private constructor(props: Props) {
    const source = [props.kind, ...props.parts].join("\u0000")

    const hex = [...CompanyIdValue.sha256(new TextEncoder().encode(source))]
      .slice(0, 16)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")

    const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)

    this.id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    Object.freeze(this)
  }

  /** 種類と、その ID を決める値の並びから ID を作る。 */
  static derive(kind: string, ...parts: ReadonlyArray<string | number>): string {
    return new CompanyIdValue({ kind, parts }).id
  }

  /**
   * 組織の変更操作の ID。trigger は ID を組み立て直せないため、操作は旧来の鍵（`org-resource:<fingerprint>` など）を
   * operation_key に持ち、ID はその鍵から決まる UUID にする。
   */
  static ofOrganizationOperation(operationKey: string): string {
    return CompanyIdValue.derive("organization-operation", operationKey)
  }

  private static rotateRight(value: number, bits: number): number {
    return (value >>> bits) | (value << (32 - bits))
  }

  /** 同期で使える SHA-256。発令の投影のように同期で決まる ID を作るためだけに使う。 */
  private static sha256(bytes: Uint8Array): Uint8Array {
    const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64)

    padded.set(bytes)
    padded[bytes.length] = 0x80

    const view = new DataView(padded.buffer)

    view.setUint32(padded.length - 8, Math.floor((bytes.length * 8) / 2 ** 32))
    view.setUint32(padded.length - 4, (bytes.length * 8) >>> 0)

    const hash = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
      0x5be0cd19,
    ])

    const words = new Uint32Array(64)

    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let index = 0; index < 16; index++) {
        words[index] = view.getUint32(offset + index * 4)
      }

      for (let index = 16; index < 64; index++) {
        const a = words[index - 15]!
        const b = words[index - 2]!
        const s0 = CompanyIdValue.rotateRight(a, 7) ^ CompanyIdValue.rotateRight(a, 18) ^ (a >>> 3)

        const s1 =
          CompanyIdValue.rotateRight(b, 17) ^ CompanyIdValue.rotateRight(b, 19) ^ (b >>> 10)

        words[index] = (words[index - 16]! + s0 + words[index - 7]! + s1) >>> 0
      }

      const fields = hash as unknown as number[]
      let a = fields[0]
      let b = fields[1]
      let c = fields[2]
      let d = fields[3]
      let e = fields[4]
      let f = fields[5]
      let g = fields[6]
      let h = fields[7]

      for (let index = 0; index < 64; index++) {
        const s1 =
          CompanyIdValue.rotateRight(e!, 6) ^
          CompanyIdValue.rotateRight(e!, 11) ^
          CompanyIdValue.rotateRight(e!, 25)

        const choice = (e! & f!) ^ (~e! & g!)

        const first =
          (h! + s1 + choice + CompanyIdValue.ROUND_CONSTANTS[index]! + words[index]!) >>> 0

        const s0 =
          CompanyIdValue.rotateRight(a!, 2) ^
          CompanyIdValue.rotateRight(a!, 13) ^
          CompanyIdValue.rotateRight(a!, 22)

        const majority = (a! & b!) ^ (a! & c!) ^ (b! & c!)
        const second = (s0 + majority) >>> 0

        h = g
        g = f
        f = e
        e = (d! + first) >>> 0
        d = c
        c = b
        b = a
        a = (first + second) >>> 0
      }

      hash[0] = (hash[0]! + a!) >>> 0
      hash[1] = (hash[1]! + b!) >>> 0
      hash[2] = (hash[2]! + c!) >>> 0
      hash[3] = (hash[3]! + d!) >>> 0
      hash[4] = (hash[4]! + e!) >>> 0
      hash[5] = (hash[5]! + f!) >>> 0
      hash[6] = (hash[6]! + g!) >>> 0
      hash[7] = (hash[7]! + h!) >>> 0
    }

    const digest = new Uint8Array(32)
    const out = new DataView(digest.buffer)

    for (let index = 0; index < 8; index++) {
      out.setUint32(index * 4, hash[index]!)
    }

    return digest
  }
}
