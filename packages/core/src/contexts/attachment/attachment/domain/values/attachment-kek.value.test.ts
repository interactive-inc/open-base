import { expect, test } from "vitest"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { AttachmentKekValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek.value"

const failed = { code: "attachment_key_unwrap_failed" }

function createKek(version = 1) {
  return new AttachmentKekValue({ version, key: crypto.getRandomValues(new Uint8Array(32)) })
}

test("添付ごとに新しい鍵を作って包み、同じKEKで取り出せる", async () => {
  const kek = createKek(3)
  const issued = await kek.issue()
  const another = await kek.issue()

  expect(issued.kekVersion).toBe(3)
  expect(issued.wrappedDek).not.toBe(another.wrappedDek)
  expect(issued.wrappedDekIv).not.toBe(another.wrappedDekIv)

  const key = await kek.unwrap(issued)

  if (key instanceof Error) {
    throw key
  }

  // 取り出した鍵は、暗号化と復号にだけ使え、外へは出せない。
  expect(key.extractable).toBe(false)
  expect([...key.usages].sort()).toEqual(["decrypt", "encrypt"])
  expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 })
})

test("別のKEK、壊れた鍵、破棄した鍵は取り出せない", async () => {
  const kek = createKek()
  const issued = await kek.issue()

  expect(await createKek().unwrap(issued)).toMatchObject(failed)
  expect(await kek.unwrap({ ...issued, wrappedDek: btoa("destroyed") })).toMatchObject(failed)
  expect(await kek.unwrap({ ...issued, wrappedDek: "%" })).toMatchObject(failed)
  expect(await kek.unwrap({ ...issued, wrappedDekIv: "%" })).toMatchObject(failed)
})

test("取り出した鍵の長さが違うときは例外にせず、鍵の失敗として返す", async () => {
  const kek = createKek()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const wrappingKey = await crypto.subtle.importKey("raw", kek.key, "AES-GCM", false, ["encrypt"])

  for (const byteLength of [10, 16]) {
    const wrappedDek = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      wrappingKey,
      new Uint8Array(byteLength),
    )

    expect(
      await kek.unwrap({
        wrappedDek: toBase64(new Uint8Array(wrappedDek)),
        wrappedDekIv: toBase64(iv),
      }),
    ).toMatchObject(failed)
  }
})
