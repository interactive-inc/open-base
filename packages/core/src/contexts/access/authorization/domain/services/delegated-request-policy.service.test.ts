import { DelegatedRequestPolicyService } from "@open-base/core/access/authorization/domain/services/delegated-request-policy.service"
import { describe, expect, test } from "vitest"

const policy = new DelegatedRequestPolicyService()

describe("DelegatedRequestPolicyService", () => {
  test("絶対パスの長さの上限と、符号化した名前を保つ", () => {
    expect(policy.allowsPath("/")).toBe(true)
    expect(policy.allowsPath("/records/%E3%81%82")).toBe(true)
    expect(policy.allowsPath("/system/oauth/authorizations-history")).toBe(true)
    expect(policy.allowsPath("/" + "a".repeat(2047))).toBe(true)
    expect(policy.allowsPath("/" + "a".repeat(2048))).toBe(false)
  })

  test("別の資格を発行する経路は綴りが変わっても拒否する", () => {
    for (const name of ["browser-login-codes", "oauth/authorizations", "oauth/mcp-grants"]) {
      expect(policy.allowsPath("/system/" + name)).toBe(false)
      expect(policy.allowsPath("/%73YSTEM/" + name.toUpperCase() + "///")).toBe(false)
    }
  })

  test("要求先や経路の解釈が変わる形を拒否する", () => {
    for (const path of [
      "",
      "a",
      "//a",
      "/a?b",
      "/a#b",
      "/a\\b",
      "/a b",
      "/a\nb",
      "/%",
      "/%2f",
      "/a/..",
      "/a/%2E",
      "/a/%2e.",
    ]) {
      expect(policy.allowsPath(path)).toBe(false)
    }
  })
})
