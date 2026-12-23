import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { describe, expect, test } from "vitest"
import { createHash } from "node:crypto"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"

function receiptBytes(): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode("%PDF-1.7 領収書 12,800円")
}

function kekOf(version: number) {
  const registry = AttachmentKekRegistryValue.fromEnv(
    createSystemAttachmentTestKekEnvironment(version),
  )

  if (registry instanceof Error) {
    throw registry
  }

  return registry.current()
}

describe("attachment envelope encryption", () => {
  test("暗号文には平文が現れず、復号すると元に戻る", async () => {
    const plaintext = receiptBytes()

    const encrypted = await kekOf(1).encrypt(plaintext)

    expect(encrypted.ciphertext).not.toEqual(plaintext)
    expect(new TextDecoder().decode(encrypted.ciphertext)).not.toContain("領収書")

    const decrypted = await kekOf(1).decrypt(encrypted.ciphertext, {
      wrappedDek: encrypted.wrappedDek,
      wrappedDekIv: encrypted.wrappedDekIv,
      contentIv: encrypted.contentIv,
      plaintextSha256: encrypted.plaintextSha256,
      byteSize: receiptBytes().byteLength,
    })

    expect(decrypted).toEqual(plaintext)
  })

  test("平文ハッシュで復号後の整合を検証できる", async () => {
    const plaintext = receiptBytes()

    const encrypted = await kekOf(1).encrypt(plaintext)

    expect(encrypted.plaintextSha256).toBe(createHash("sha256").update(plaintext).digest("hex"))
  })

  test("同じ内容でも DEK と IV が毎回変わる", async () => {
    const first = await kekOf(1).encrypt(receiptBytes())

    const second = await kekOf(1).encrypt(receiptBytes())

    expect(first.contentIv).not.toBe(second.contentIv)
    expect(first.wrappedDek).not.toBe(second.wrappedDek)
    expect(first.ciphertext).not.toEqual(second.ciphertext)
  })

  test("別の KEK では復号できない", async () => {
    const encrypted = await kekOf(1).encrypt(receiptBytes())

    const decrypted = await kekOf(2).decrypt(encrypted.ciphertext, {
      wrappedDek: encrypted.wrappedDek,
      wrappedDekIv: encrypted.wrappedDekIv,
      contentIv: encrypted.contentIv,
      plaintextSha256: encrypted.plaintextSha256,
      byteSize: receiptBytes().byteLength,
    })

    expect(decrypted).toBeInstanceOf(Error)
  })

  test("鍵を破棄すると暗号文は残っていても復号できない", async () => {
    const encrypted = await kekOf(1).encrypt(receiptBytes())

    // crypto-shredding は wrappedDek を失うこと。暗号文だけでは戻せない
    const decrypted = await kekOf(1).decrypt(encrypted.ciphertext, {
      wrappedDek: btoa("destroyed"),
      wrappedDekIv: encrypted.wrappedDekIv,
      contentIv: encrypted.contentIv,
      plaintextSha256: encrypted.plaintextSha256,
      byteSize: receiptBytes().byteLength,
    })

    expect(decrypted).toBeInstanceOf(Error)
  })
})

describe("AttachmentKekRegistry", () => {
  test("未設定は利用時に拒否する", () => {
    expect(AttachmentKekRegistryValue.fromEnv(undefined)).toBeInstanceOf(Error)
    expect(AttachmentKekRegistryValue.fromEnv("")).toBeInstanceOf(Error)
  })

  test("最大 version を現行鍵にし、旧 version も解決できる", () => {
    const registry = AttachmentKekRegistryValue.fromEnv(
      JSON.stringify({
        1: JSON.parse(createSystemAttachmentTestKekEnvironment(1))["1"],
        2: JSON.parse(createSystemAttachmentTestKekEnvironment(2))["2"],
      }),
    )

    if (registry instanceof Error) {
      throw registry
    }

    expect(registry.current().version).toBe(2)
    expect(registry.resolve(1)).not.toBeInstanceOf(Error)
  })

  test("設定に無い version は fail-closed で拒否する", () => {
    const registry = AttachmentKekRegistryValue.fromEnv(createSystemAttachmentTestKekEnvironment(1))

    if (registry instanceof Error) {
      throw registry
    }

    expect(registry.resolve(9)).toBeInstanceOf(Error)
  })

  test("鍵長が 32 バイトでなければ拒否する", () => {
    expect(AttachmentKekRegistryValue.fromEnv(JSON.stringify({ 1: btoa("short") }))).toBeInstanceOf(
      Error,
    )
  })

  test("base64 の鍵を 32 バイトへ復元する", () => {
    const registry = AttachmentKekRegistryValue.fromEnv(createSystemAttachmentTestKekEnvironment(1))

    if (registry instanceof Error) {
      throw registry
    }

    expect(registry.current().key.byteLength).toBe(32)
    expect(Buffer.from(registry.current().key).toString("base64")).toBe(
      JSON.parse(createSystemAttachmentTestKekEnvironment(1))["1"],
    )
  })
})
