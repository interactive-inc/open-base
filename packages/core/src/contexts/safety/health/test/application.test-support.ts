import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

export const testSealer = JsonSealer.fromEnv(undefined, "TEST_KEYS")
