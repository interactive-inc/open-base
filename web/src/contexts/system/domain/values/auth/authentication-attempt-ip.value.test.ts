import { expect, test } from "bun:test"
import { AuthenticationAttemptIpValue } from "@system/domain/values/auth/authentication-attempt-ip.value"

test.each([
  ["2001:db8::1", "2001:db8:0:0::/64"],
  ["2001:0DB8:0000:0000:FFFF:0:0:abcd", "2001:db8:0:0::/64"],
  ["2001:db8:0:1::1", "2001:db8:0:1::/64"],
  ["192.0.2.1", "192.0.2.1"],
  ["::ffff:192.0.2.1", "192.0.2.1"],
  ["::ffff:c000:201", "192.0.2.1"],
  ["2001:db8:0:0:0:ffff:c000:201", "2001:db8:0:0::/64"],
  ["::1", "0:0:0:0::/64"],
  [null, "anonymous"],
  ["", "anonymous"],
  ["unknown", "anonymous"],
  ["192.0.2.1, 198.51.100.1", "anonymous"],
  ["192.0.2.999", "anonymous"],
  ["2001:db8::1]/path", "anonymous"],
  ["2001:db8::1%zone", "anonymous"],
  ["1:2:3:4:5:6:7:8:9", "anonymous"],
])("接続元を集計用の表記へまとめる %s", (ip, expected) => {
  expect(new AuthenticationAttemptIpValue(ip).toString()).toBe(expected)
})
