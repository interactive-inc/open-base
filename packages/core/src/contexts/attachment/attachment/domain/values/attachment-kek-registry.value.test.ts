import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { describe, expect, test } from "vitest"
import { AttachmentKekRegistryValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek-registry.value"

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

  test.each(["0", "-1", "0.5", "01", "+1", "1.0", "1e0", "0x1", " 1", "1 ", "9007199254740992"])(
    "鍵の版に %s を受け付けず、同じ版を別の表記で上書きさせない",
    (alias) => {
      const key = JSON.parse(createSystemAttachmentTestKekEnvironment(1))["1"]
      const registry = AttachmentKekRegistryValue.fromEnv(JSON.stringify({ 1: key, [alias]: key }))
      expect(registry).toMatchObject({ code: "attachment_kek_invalid" })
    },
  )

  test("安全に表せる最大の整数の版も解決できる", () => {
    const registry = AttachmentKekRegistryValue.fromEnv(
      createSystemAttachmentTestKekEnvironment(Number.MAX_SAFE_INTEGER),
    )
    if (registry instanceof Error) {
      throw registry
    }
    expect(registry.current().version).toBe(Number.MAX_SAFE_INTEGER)
    expect(registry.resolve(Number.MAX_SAFE_INTEGER)).not.toBeInstanceOf(Error)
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
