import { productionSources, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"

describe("System authentication runtime boundary", () => {
  test("System production sourceに旧JWT Sessionと旧table経路を再導入しない", () => {
    const retiredRuntimePattern =
      /verifyLegacy|SessionTokenService|MobileSessionTokenService|AccountTokencollectionFields|system-runtime|passwordResetTokens|loginAttempts|password_reset_tokens|login_attempts|userIdentities|\busers\b|\bauditLogs\b|bootstrapState|entityIdAliases|deletedRecords|\buser_identities\b|\busers\b|\baudit_logs\b|\bbootstrap_state\b|\bentity_id_aliases\b|\bdeleted_records\b/
    const violations = productionSources("system")
      .filter((path) => !path.endsWith(".test.ts") && !path.startsWith("test/"))
      .filter((path) => retiredRuntimePattern.test(sourceText(path)))

    expect(violations).toEqual([])
  })
})
