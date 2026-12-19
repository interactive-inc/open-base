import { z } from "zod"

const bytes = new TextEncoder()
export const checkpointSchema = z.strictObject({
  sequence: z.int().positive(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{128}$/),
})
export type Checkpoint = z.infer<typeof checkpointSchema>
export const genesis = "0".repeat(64)
export function hex(input: ArrayBuffer) {
  return Array.from(new Uint8Array(input), (byte) => byte.toString(16).padStart(2, "0")).join("")
}
export async function envelopeDigest(sequence: number, previous: string, envelope: string) {
  return hex(
    await crypto.subtle.digest(
      "SHA-256",
      bytes.encode(JSON.stringify([sequence, previous, envelope])),
    ),
  )
}
export function signedBytes(sequence: number, digest: string) {
  return bytes.encode(JSON.stringify(["app-audit-v1", sequence, digest]))
}
export async function verifyCheckpoint(key: CryptoKey, checkpoint: Checkpoint) {
  const { sequence, digest, signature } = checkpointSchema.parse(checkpoint)
  const sig = Uint8Array.from(signature.match(/../g) ?? [], (part) => parseInt(part, 16))
  if (
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      sig,
      signedBytes(sequence, digest),
    ))
  )
    throw new Error("Invalid archive signature")
}
