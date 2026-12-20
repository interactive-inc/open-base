import { UnavailableError } from "@open-base/core/lib/errors"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

/** 鍵は256ビット。base64で環境変数に置く。 */
const KEY_BYTE_LENGTH = 32

/** AES-GCMのnonce。値ごとに乱数で作る96ビット。 */
const NONCE_BYTE_LENGTH = 12

/** 封筒の形の版。形を変えるときに上げる。 */
const ENVELOPE_VERSION = 1

/** 関連データの先頭に置く用途の名前。別の用途の暗号文と取り違えないため。 */
const ASSOCIATED_DATA_LABEL = "open-base/sealed-json/v1"

/** 鍵の識別子の上限。D1の整数と比べられる範囲に限る。 */
const MAX_KEY_ID = 2147483647

/**
 * 暗号化したJSONの値。`kid` は暗号化に使った鍵の識別子、`iv` はnonce、`ct` は認証の符号を含む暗号文で、
 * どちらもbase64。平文の値も、平文の長さ以外の性質も持たない。
 */
export type SealedEnvelope = Readonly<{ v: 1; kid: number; iv: string; ct: string }>

/**
 * 暗号文を結び付ける行。表、行の識別子、版を関連データに入れ、別の表や行や版へ暗号文を移すと開けなくする。
 */
export type SealedBinding = Readonly<{ table: string; id: string; revision: number }>

function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
  } catch {
    return null
  }
}

function associatedData(binding: SealedBinding, kid: number) {
  return new TextEncoder().encode(
    JSON.stringify([ASSOCIATED_DATA_LABEL, binding.table, binding.id, binding.revision, kid]),
  )
}

function isBinding(binding: SealedBinding) {
  return (
    binding.table.length > 0 &&
    binding.id.length > 0 &&
    Number.isSafeInteger(binding.revision) &&
    binding.revision >= 0
  )
}

/**
 * 環境変数の鍵の一覧。`{"1": "<base64 32 bytes>", "2": "..."}` の形で、最大の識別子が書き込みに使う今の鍵になる。
 * 鍵を替えている間は古い識別子も残し、古い鍵で暗号化した値を読めるようにする。形は添付の `ATTACHMENT_KEKS` と同じ。
 */
class SealingKeyRing {
  private constructor(
    private readonly keys: ReadonlyMap<number, CryptoKey>,
    readonly currentId: number,
  ) {
    Object.freeze(this)
  }

  static async parse(
    raw: string | undefined,
    name: string,
  ): Promise<SealingKeyRing | UnavailableError> {
    if (raw === undefined || raw.trim() === "")
      return new UnavailableError(`${name} が設定されていません`, "sealed_json_key_unconfigured")
    const invalid = (detail: string) =>
      new UnavailableError(`${name} が不正です: ${detail}`, "sealed_json_key_invalid")
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return invalid("JSONではありません")
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return invalid("鍵の識別子をキーにしたobjectにしてください")
    const keys = new Map<number, CryptoKey>()
    for (const [id, value] of Object.entries(parsed)) {
      const kid = Number(id)
      if (!/^[1-9][0-9]*$/u.test(id) || !Number.isSafeInteger(kid) || kid > MAX_KEY_ID)
        return invalid("鍵の識別子は1以上の整数にしてください")
      const bytes = typeof value === "string" ? decodeBase64(value) : null
      if (bytes === null || bytes.length !== KEY_BYTE_LENGTH)
        return invalid(`鍵は${KEY_BYTE_LENGTH}バイトのbase64にしてください`)
      keys.set(
        kid,
        await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, [
          "encrypt",
          "decrypt",
        ]),
      )
    }
    if (keys.size === 0) return invalid("鍵がありません")
    return new SealingKeyRing(keys, Math.max(...keys.keys()))
  }

  key(kid: number) {
    return this.keys.get(kid) ?? null
  }
}

/**
 * JSONの値をWebCryptoのAES-GCMで暗号化し、封筒にする。nonceは値ごとに乱数で作り、関連データに表、行の識別子、版、
 * 鍵の識別子を入れる。鍵は環境変数の一覧から読み、無いか形が崩れていれば暗号化も復号も断る。復号は、鍵が違う、
 * 暗号文か関連データが変えられた、知らない鍵の識別子を指すときに失敗を返し、平文を返さない。
 *
 * 鍵の一覧は使う時に読む。暗号化の値を使わない配備を起動の時に止めないため。
 */
export class JsonSealer {
  private ring: Promise<SealingKeyRing | UnavailableError> | null = null

  private constructor(
    private readonly raw: string | undefined,
    private readonly name: string,
  ) {}

  /** 環境変数の値と、その名前から作る。名前は失敗の説明にだけ使い、鍵の値は説明に入れない。 */
  static fromEnv(raw: string | undefined, name: string) {
    return new JsonSealer(raw, name)
  }

  private keys() {
    this.ring ??= SealingKeyRing.parse(this.raw, this.name)
    return this.ring
  }

  /** 値を今の鍵で暗号化する。 */
  async seal(value: unknown, binding: SealedBinding): Promise<SealedEnvelope | UnavailableError> {
    if (!isBinding(binding))
      return new UnavailableError("暗号化の結び付け先が不正です", "sealed_json_binding_invalid")
    const ring = await this.keys()
    if (ring instanceof Error) return ring
    const plaintext = JSON.stringify(value)
    if (plaintext === undefined)
      return new UnavailableError("JSONにできない値です", "sealed_json_value_invalid")
    const kid = ring.currentId
    const key = ring.key(kid)
    if (key === null)
      return new UnavailableError("今の鍵を解決できません", "sealed_json_key_unknown")
    const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTE_LENGTH))
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: associatedData(binding, kid) },
      key,
      new TextEncoder().encode(plaintext),
    )
    return {
      v: ENVELOPE_VERSION,
      kid,
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(ciphertext)),
    }
  }

  /** 封筒を開き、暗号化したJSONの値を返す。開けなければ失敗を返す。 */
  async open(envelope: unknown, binding: SealedBinding): Promise<unknown> {
    const shape = parseEnvelope(envelope)
    if (shape === null || !isBinding(binding))
      return new UnavailableError("暗号化した値の形が不正です", "sealed_json_envelope_invalid")
    const ring = await this.keys()
    if (ring instanceof Error) return ring
    const key = ring.key(shape.kid)
    if (key === null)
      return new UnavailableError(
        `${this.name} に暗号化に使った鍵がありません: ${shape.kid}`,
        "sealed_json_key_unknown",
      )
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: shape.iv, additionalData: associatedData(binding, shape.kid) },
        key,
        shape.ct,
      )
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(plaintext),
      ) as unknown
    } catch {
      return new UnavailableError("暗号化した値を開けません", "sealed_json_open_failed")
    }
  }
}

function parseEnvelope(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !["v", "kid", "iv", "ct"].includes(key))) return null
  if (record.v !== ENVELOPE_VERSION) return null
  const kid = record.kid
  if (typeof kid !== "number" || !Number.isSafeInteger(kid) || kid < 1 || kid > MAX_KEY_ID)
    return null
  const iv = typeof record.iv === "string" ? decodeBase64(record.iv) : null
  const ct = typeof record.ct === "string" ? decodeBase64(record.ct) : null
  if (iv === null || iv.length !== NONCE_BYTE_LENGTH || ct === null || ct.length < 16) return null
  return { kid, iv, ct }
}

/** 値を封筒にして返す側の接続点。各contextの封の接続点はこの形を使う。 */
export type JsonSealerPort = Pick<JsonSealer, "seal" | "open">

/**
 * 記録の値を、平文で残す項目と封筒に分ける。平文の項目はそのまま、残りの項目は `sealed` の封筒に入れる。平文の項目
 * は問い合わせ、制約、triggerが使う項目に限る。
 */
export async function sealRecord(
  sealer: JsonSealerPort,
  value: Readonly<Record<string, unknown>>,
  plain: ReadonlyArray<string>,
  binding: SealedBinding,
): Promise<Record<string, unknown> | UnavailableError> {
  if ("sealed" in value)
    return new UnavailableError("記録が封筒の名前の項目を持ちます", "sealed_json_value_invalid")
  const kept: Record<string, unknown> = {}
  const secret: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value))
    if (plain.includes(key)) kept[key] = item
    else secret[key] = item
  const sealed = await sealer.seal(secret, binding)
  if (sealed instanceof Error) return sealed
  return { ...kept, sealed }
}

/**
 * `sealRecord` で保存した値を開き、平文の項目と封筒の中の項目を一つの値に戻す。平文の項目と封筒の中の項目が重なれば、
 * 書き換えられたとして失敗を返す。
 */
export async function openRecord(
  sealer: JsonSealerPort,
  stored: unknown,
  binding: SealedBinding,
): Promise<Record<string, unknown> | UnavailableError> {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored))
    return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
  const { sealed, ...kept } = stored as Record<string, unknown>
  const secret = await sealer.open(sealed, binding)
  if (secret instanceof Error)
    return secret instanceof UnavailableError
      ? secret
      : new UnavailableError("暗号化した値を開けません", "sealed_json_open_failed")
  if (typeof secret !== "object" || secret === null || Array.isArray(secret))
    return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
  for (const key of Object.keys(secret))
    if (key in kept)
      return new UnavailableError("暗号化した記録の形が不正です", "sealed_json_envelope_invalid")
  return { ...kept, ...(secret as Record<string, unknown>) }
}

/** 封筒の鍵の識別子。封筒の形が崩れていれば null。 */
export function envelopeKeyId(envelope: unknown) {
  return parseEnvelope(envelope)?.kid ?? null
}

/**
 * 封筒を今の鍵で暗号化し直す。古い封筒を開き、同じ値を同じ結び付け先で今の鍵で暗号化し、新しい封筒も開いて、二つの
 * 値が同じであることを確かめてから新しい封筒を返す。今の鍵の識別子が古い封筒の識別子より大きくなければ断る。鍵の
 * 識別子を下げず、同じ識別子のまま暗号文だけを替えないため。データベースは封筒を開けないので、中身が同じことはここで
 * 確かめる。
 */
export async function resealEnvelope(
  sealer: JsonSealerPort,
  envelope: unknown,
  binding: SealedBinding,
): Promise<SealedEnvelope | UnavailableError> {
  const from = envelopeKeyId(envelope)
  if (from === null)
    return new UnavailableError("暗号化した値の形が不正です", "sealed_json_envelope_invalid")
  const value = await sealer.open(envelope, binding)
  if (value instanceof Error)
    return value instanceof UnavailableError
      ? value
      : new UnavailableError("暗号化した値を開けません", "sealed_json_open_failed")
  const next = await sealer.seal(value, binding)
  if (next instanceof Error) return next
  if (next.kid <= from)
    return new UnavailableError(
      "暗号化し直す鍵の識別子が元の鍵より大きくありません",
      "sealed_json_key_not_newer",
    )
  const reopened = await sealer.open(next, binding)
  if (reopened instanceof Error || JSON.stringify(reopened) !== JSON.stringify(value))
    return new UnavailableError(
      "暗号化し直した値が元の値と一致しません",
      "sealed_json_reseal_mismatch",
    )
  return next
}
