import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { describe, expect, test } from "vitest"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"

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
