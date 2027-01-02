import { expect, test } from "vitest"
import { AttachmentChunkCipherValue } from "@open-base/core/attachment/attachment/domain/values/attachment-chunk-cipher.value"
import { AttachmentKekRegistryValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek-registry.value"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { wholeEncryptedAttachment } from "@tests/system/whole-encrypted-attachment.test-support"

const mebibyte = 1024 * 1024
const failed = { code: "attachment_decrypt_failed" }

function createKey() {
  const raw = crypto.getRandomValues(new Uint8Array(32))

  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])
}

async function createCipher(props: Partial<{ attachmentId: string; byteSize: number }> = {}) {
  return new AttachmentChunkCipherValue({
    key: await createKey(),
    attachmentId: "attachment",
    byteSize: 2 * mebibyte + 3,
    contentIv: null,
    ...props,
  })
}

/** 暗号化したかたまりを、保存先に並ぶ形の一つの列にする。 */
async function seal(
  cipher: AttachmentChunkCipherValue,
  index: number,
  chunk: Uint8Array<ArrayBuffer>,
) {
  return new Uint8Array(await new Blob([...(await cipher.seal(index, chunk))]).arrayBuffer())
}

test.each([
  [1, 1, 1 + 28],
  [mebibyte, mebibyte, mebibyte + 28],
  [mebibyte + 1, mebibyte, mebibyte + 1 + 2 * 28],
  [5000 * mebibyte, mebibyte, 5000 * (mebibyte + 28)],
])("%iバイトの本体を、1MiBまでのかたまりに分けて保存する", async (byteSize, chunk, stored) => {
  const cipher = await createCipher({ byteSize })

  expect(cipher.chunkByteSize).toBe(chunk)
  expect(cipher.storedChunkByteSize).toBe(chunk + 28)
  expect(cipher.storedByteSize).toBe(stored)
})

test("何バイト目が何番目のかたまりに入るかを、境目でも間違えない", async () => {
  const cipher = await createCipher()

  expect([0, mebibyte - 1, mebibyte, 2 * mebibyte + 2].map((at) => cipher.indexAt(at))).toEqual([
    0, 0, 1, 2,
  ])
})

test("暗号化したかたまりは、同じ番号で開くと元に戻る", async () => {
  const cipher = await createCipher()
  const chunk = new TextEncoder().encode("領収書 12,800円")
  const stored = await seal(cipher, 2, chunk)

  expect(stored.byteLength).toBe(chunk.byteLength + 28)
  expect(new TextDecoder().decode(stored)).not.toContain("領収書")
  expect(await cipher.open(2, stored)).toEqual(chunk)
})

test("同じ内容を同じ番号で暗号化しても、IV は毎回変わる", async () => {
  const cipher = await createCipher()
  const chunk = new Uint8Array(16)
  const stored = await Promise.all(Array.from({ length: 20 }, () => seal(cipher, 0, chunk)))

  expect(new Set(stored.map((bytes) => bytes.subarray(0, 12).join())).size).toBe(20)
})

test("番号、添付、全体の大きさ、鍵のどれかが違うかたまりを開かない", async () => {
  const key = await createKey()
  const props = { key, attachmentId: "attachment", byteSize: 2 * mebibyte + 3, contentIv: null }
  const chunk = new Uint8Array([1, 2, 3])
  const stored = await seal(new AttachmentChunkCipherValue(props), 2, chunk)

  expect(await new AttachmentChunkCipherValue(props).open(2, stored)).toEqual(chunk)
  expect(await new AttachmentChunkCipherValue(props).open(1, stored)).toMatchObject(failed)

  for (const changed of [
    { attachmentId: "another" },
    { byteSize: 2 * mebibyte + 2 },
    { key: await createKey() },
  ]) {
    const cipher = new AttachmentChunkCipherValue({ ...props, ...changed })

    expect(await cipher.open(2, stored)).toMatchObject(failed)
  }
})

test("1ビットでも変わったか、短くなったかたまりを開かない", async () => {
  const cipher = await createCipher()
  const stored = await seal(cipher, 0, new Uint8Array([1, 2, 3]))

  for (let at = 0; at < stored.byteLength; at += 1) {
    const changed = new Uint8Array(stored)
    changed[at] = (changed[at] ?? 0) ^ 1

    expect(await cipher.open(0, changed)).toMatchObject(failed)
    expect(await cipher.open(0, stored.slice(0, at))).toMatchObject(failed)
  }
})

test("本体を丸ごと暗号化していた頃の添付を、一つのかたまりとして開く", async () => {
  const registry = AttachmentKekRegistryValue.fromEnv(createSystemAttachmentTestKekEnvironment(1))

  if (registry instanceof Error) {
    throw registry
  }

  const key = await registry.current().unwrap(wholeEncryptedAttachment)

  if (key instanceof Error) {
    throw key
  }

  const props = {
    key,
    attachmentId: "attachment",
    byteSize: wholeEncryptedAttachment.plaintext.byteLength,
    contentIv: wholeEncryptedAttachment.contentIv,
  }
  const cipher = new AttachmentChunkCipherValue(props)

  expect(cipher.storedByteSize).toBe(wholeEncryptedAttachment.ciphertext.byteLength)
  expect(cipher.indexAt(props.byteSize - 1)).toBe(0)
  expect(await cipher.open(0, wholeEncryptedAttachment.ciphertext)).toEqual(
    wholeEncryptedAttachment.plaintext,
  )

  for (const contentIv of ["%", "", null]) {
    expect(
      await new AttachmentChunkCipherValue({ ...props, contentIv }).open(
        0,
        wholeEncryptedAttachment.ciphertext,
      ),
    ).toMatchObject(failed)
  }
})
