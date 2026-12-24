import { expect, test } from "vitest"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { AttachmentKekValue } from "@open-base/core/system/attachment/domain/values/attachment-kek.value"

const content = new Uint8Array([1, 2, 3])

test("添付を暗号化し、対応する鍵で元の内容を復元する", async () => {
  const kek = new AttachmentKekValue({
    version: 1,
    key: crypto.getRandomValues(new Uint8Array(32)),
  })
  const encrypted = await kek.encrypt(content)

  expect(await kek.decrypt(encrypted.ciphertext, { ...encrypted, byteSize: 3 })).toEqual(content)
})

test("預かった時の大きさかハッシュに一致しない内容を返さない", async () => {
  const kek = new AttachmentKekValue({
    version: 1,
    key: crypto.getRandomValues(new Uint8Array(32)),
  })
  const encrypted = await kek.encrypt(content)
  const mismatch = { code: "attachment_integrity_mismatch" }

  expect(await kek.decrypt(encrypted.ciphertext, { ...encrypted, byteSize: 4 })).toMatchObject(
    mismatch,
  )
  expect(
    await kek.decrypt(encrypted.ciphertext, {
      ...encrypted,
      byteSize: 3,
      plaintextSha256: "0".repeat(64),
    }),
  ).toMatchObject(mismatch)
})

test("base64でない鍵の材料は復号の失敗として返す", async () => {
  const kek = new AttachmentKekValue({
    version: 1,
    key: crypto.getRandomValues(new Uint8Array(32)),
  })
  const encrypted = await kek.encrypt(content)

  expect(
    await kek.decrypt(encrypted.ciphertext, { ...encrypted, byteSize: 3, wrappedDek: "%" }),
  ).toMatchObject({ code: "attachment_key_unwrap_failed" })
  expect(
    await kek.decrypt(encrypted.ciphertext, { ...encrypted, byteSize: 3, contentIv: "%" }),
  ).toMatchObject({ code: "attachment_decrypt_failed" })
})

test("取り出した鍵の長さが違うときは例外にせず、鍵の失敗として返す", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32))
  const kek = new AttachmentKekValue({ version: 1, key })
  const encrypted = await kek.encrypt(content)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const wrappingKey = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"])

  for (const byteLength of [10, 16]) {
    const wrappedDek = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      wrappingKey,
      new Uint8Array(byteLength),
    )

    expect(
      await kek.decrypt(encrypted.ciphertext, {
        ...encrypted,
        byteSize: 3,
        wrappedDek: toBase64(new Uint8Array(wrappedDek)),
        wrappedDekIv: toBase64(iv),
      }),
    ).toMatchObject({ code: "attachment_key_unwrap_failed" })
  }
})
