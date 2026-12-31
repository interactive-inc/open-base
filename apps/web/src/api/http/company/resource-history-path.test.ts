import { expect, test } from "vitest"
import { resourceHistoryPath } from "@/api/http/company/resource-history-path"

const prefix = "/company/resource-history/person/"

test.each([
  ["person:abc", "person%3Aabc"],
  ["person%3aabc", "person%3Aabc"],
  ["部署:東", "%E9%83%A8%E7%BD%B2%3A%E6%9D%B1"],
  ["a%3Fb%23c%25", "a%3Fb%23c%25"],
])("会社の資源 ID %s を一節として符号化する", (input, expected) => {
  expect(resourceHistoryPath.parse(prefix + input)).toBe(prefix + expected)
})

test.each([
  ".",
  "..",
  "%2e%2E",
  "%252E%252E",
  "a%2fb",
  "a%5Cb",
  "a%252Fb",
  "a\\b",
  "a?b",
  "a#b",
  "a%",
  "a%00b",
  "a b",
  "a\nb",
])("経路を変える入力や不正な符号化を拒否する %s", (input) => {
  expect(resourceHistoryPath.safeParse(prefix + input).success).toBe(false)
})
