import { parseEnvelope } from "@open-base/core/lib/crypto/sealed-envelope"

/** 封筒の鍵の識別子。封筒の形が崩れていれば null。 */
export function envelopeKeyId(envelope: unknown) {
  return parseEnvelope(envelope)?.kid ?? null
}
