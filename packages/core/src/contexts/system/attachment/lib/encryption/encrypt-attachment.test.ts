import { expect, test } from "vitest"
import { encryptAttachment } from "@open-base/core/system/attachment/lib/encryption/encrypt-attachment"
import { decryptAttachment } from "@open-base/core/system/attachment/lib/encryption/decrypt-attachment"

test("添付を暗号化し、対応する鍵で元の内容を復元する", async () => {
  const content = new Uint8Array([1, 2, 3])
  const key = { version: 1, key: crypto.getRandomValues(new Uint8Array(32)) }
  const encrypted = await encryptAttachment(content, key)
  expect(await decryptAttachment(encrypted.ciphertext, encrypted, key)).toEqual(content)
})
