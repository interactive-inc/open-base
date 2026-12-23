import { z } from "zod"

const schema = z.strictObject({
  sequence: z.int().positive(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{128}$/),
})

const algorithm = { name: "ECDSA", hash: "SHA-256" }

const genesis = "0".repeat(64)

type Props = z.output<typeof schema>

/** 監査の保管先が、ある番号までの記録を受け取った証明。前の記録の要約値をつなぎ、抜けと書き換えを見つける。 */
export class AuditCheckpointValue {
  readonly sequence

  readonly digest

  readonly signature

  constructor(props: Props) {
    const parsed = schema.parse(props)

    this.sequence = parsed.sequence
    this.digest = parsed.digest
    this.signature = parsed.signature
    Object.freeze(this)
  }

  /** 次の記録がつなぐ要約値。最初の記録は、決めた初期値につなぐ。 */
  static digestBefore(this: void, previous: AuditCheckpointValue | null | undefined): string {
    return previous?.digest ?? genesis
  }

  /** 番号、前の要約値、記録の本文から、この番号までの要約値を求める。 */
  static async digestOf(
    this: void,
    sequence: number,
    previous: string,
    envelope: string,
  ): Promise<string> {
    return AuditCheckpointValue.toHex(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([sequence, previous, envelope])),
      ),
    )
  }

  /** 保管先の鍵で受け取りを証明する。 */
  static async sign(
    this: void,
    sequence: number,
    digest: string,
    key: CryptoKey,
  ): Promise<AuditCheckpointValue> {
    const signature = await crypto.subtle.sign(
      algorithm,
      key,
      AuditCheckpointValue.signedBytes(sequence, digest),
    )

    return new AuditCheckpointValue({
      sequence,
      digest,
      signature: AuditCheckpointValue.toHex(signature),
    })
  }

  /** 保管先の署名でなければ止める。 */
  async verify(key: CryptoKey): Promise<void> {
    const signature = Uint8Array.from(this.signature.match(/../g) ?? [], (part) =>
      parseInt(part, 16),
    )

    if (
      !(await crypto.subtle.verify(
        algorithm,
        key,
        signature,
        AuditCheckpointValue.signedBytes(this.sequence, this.digest),
      ))
    ) {
      throw new Error("Invalid archive signature")
    }
  }

  private static signedBytes(sequence: number, digest: string) {
    return new TextEncoder().encode(JSON.stringify(["app-audit-v1", sequence, digest]))
  }

  private static toHex(input: ArrayBuffer): string {
    return Array.from(new Uint8Array(input), (byte) => byte.toString(16).padStart(2, "0")).join("")
  }
}
