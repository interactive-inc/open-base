import { expect, test } from "vitest"
import { JsonSealer, type JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { openRecord } from "@open-base/core/lib/crypto/open-record"
import { sealRecord } from "@open-base/core/lib/crypto/seal-record"
import { resealEnvelope } from "@open-base/core/lib/crypto/reseal-envelope"
import type { SealedEnvelope } from "@open-base/core/lib/crypto/sealed-envelope"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { UnavailableError } from "@open-base/core/lib/errors"

/** 試験のたびに作る乱数の鍵。実際の鍵をリポジトリに置かない。 */
const randomKey = () => toBase64(crypto.getRandomValues(new Uint8Array(32)))
const keysOf = (entries: Record<string, string>) => JSON.stringify(entries)
const binding = { table: "example_records", id: "record-1", revision: 1 }
const value = { body: "An invented account.", tags: ["a", "b"], count: 3, flag: false }

const codeOf = (result: unknown) => (result instanceof UnavailableError ? result.code : null)

test("暗号化した値は同じ結び付け先で元に戻り、封筒は平文を含まず、nonceは値ごとに変わる", async () => {
  const sealer = JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS")
  const first = await sealer.seal(value, binding)
  const second = await sealer.seal(value, binding)
  if (first instanceof Error || second instanceof Error) {
    throw new Error("seal failed")
  }
  expect(first).toMatchObject({ v: 1, kid: 1 })
  expect(JSON.stringify(first)).not.toContain("invented")
  expect(first.iv).not.toBe(second.iv)
  expect(first.ct).not.toBe(second.ct)
  expect(await sealer.open(first, binding)).toEqual(value)
})

test("暗号文、nonce、鍵の識別子を変えると開けない", async () => {
  const sealer = JsonSealer.fromEnv(keysOf({ "1": randomKey(), "2": randomKey() }), "EXAMPLE_KEYS")
  const sealed = (await sealer.seal(value, binding)) as SealedEnvelope
  const flip = (text: string) => {
    const bytes = Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
    bytes[0] = bytes[0]! ^ 1
    return toBase64(bytes)
  }
  expect(codeOf(await sealer.open({ ...sealed, ct: flip(sealed.ct) }, binding))).toBe(
    "sealed_json_open_failed",
  )
  expect(codeOf(await sealer.open({ ...sealed, iv: flip(sealed.iv) }, binding))).toBe(
    "sealed_json_open_failed",
  )
  expect(codeOf(await sealer.open({ ...sealed, kid: 1 }, binding))).toBe("sealed_json_open_failed")
  expect(codeOf(await sealer.open({ ...sealed, extra: 1 }, binding))).toBe(
    "sealed_json_envelope_invalid",
  )
  expect(codeOf(await sealer.open("not an envelope", binding))).toBe("sealed_json_envelope_invalid")
})

test("表、行の識別子、版のどれかが違えば開けない", async () => {
  const sealer = JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS")
  const sealed = await sealer.seal(value, binding)
  for (const other of [
    { ...binding, table: "other_records" },
    { ...binding, id: "record-2" },
    { ...binding, revision: 2 },
  ]) {
    expect(codeOf(await sealer.open(sealed, other))).toBe("sealed_json_open_failed")
  }
})

test("別の鍵では開けず、知らない鍵の識別子は鍵が無いとして断る", async () => {
  const sealed = await JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS").seal(
    value,
    binding,
  )
  const other = JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS")
  expect(codeOf(await other.open(sealed, binding))).toBe("sealed_json_open_failed")
  const unknown = JsonSealer.fromEnv(keysOf({ "2": randomKey() }), "EXAMPLE_KEYS")
  const result = await unknown.open(sealed, binding)
  expect(codeOf(result)).toBe("sealed_json_key_unknown")
  expect((result as Error).message).not.toMatch(/[A-Za-z0-9+/]{40,}/u)
})

test("鍵を替えても古い識別子の鍵で読め、書き込みは最大の識別子の鍵を使う", async () => {
  const old = randomKey()
  const sealed = await JsonSealer.fromEnv(keysOf({ "1": old }), "EXAMPLE_KEYS").seal(value, binding)
  const rotated = JsonSealer.fromEnv(keysOf({ "1": old, "2": randomKey() }), "EXAMPLE_KEYS")
  expect(await rotated.open(sealed, binding)).toEqual(value)
  expect(await rotated.seal(value, binding)).toMatchObject({ kid: 2 })
})

test("鍵が無いか形が崩れていれば、暗号化も復号も断る", async () => {
  const sealed = await JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS").seal(
    value,
    binding,
  )
  for (const [raw, code] of [
    [undefined, "sealed_json_key_unconfigured"],
    ["", "sealed_json_key_unconfigured"],
    ["not json", "sealed_json_key_invalid"],
    ["[]", "sealed_json_key_invalid"],
    ["{}", "sealed_json_key_invalid"],
    [keysOf({ "0": randomKey() }), "sealed_json_key_invalid"],
    [keysOf({ "01": randomKey() }), "sealed_json_key_invalid"],
    [keysOf({ "1": toBase64(new Uint8Array(16)) }), "sealed_json_key_invalid"],
    [keysOf({ "1": "***" }), "sealed_json_key_invalid"],
  ] as const) {
    const sealer = JsonSealer.fromEnv(raw, "EXAMPLE_KEYS")
    expect(codeOf(await sealer.seal(value, binding))).toBe(code)
    expect(codeOf(await sealer.open(sealed, binding))).toBe(code)
  }
})

test("記録は平文の項目と封筒に分かれ、開くと元の値に戻り、重なる項目は書き換えとして断る", async () => {
  const sealer = JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS")
  const record = { id: "record-1", status: "open", reason: "Invented reason." }
  const stored = await sealRecord(sealer, record, ["id", "status"], binding)
  if (stored instanceof Error) {
    throw stored
  }
  expect(Object.keys(stored)).toEqual(["id", "status", "sealed"])
  expect(JSON.stringify(stored)).not.toContain("Invented")
  expect(await openRecord(sealer, stored, binding)).toEqual(record)
  expect(codeOf(await openRecord(sealer, { ...stored, sealed: undefined }, binding))).toBe(
    "sealed_json_envelope_invalid",
  )
  const overlapping = await sealRecord(sealer, record, ["id"], binding)
  if (overlapping instanceof Error) {
    throw overlapping
  }
  expect(codeOf(await openRecord(sealer, { ...overlapping, status: "open" }, binding))).toBe(
    "sealed_json_envelope_invalid",
  )
  expect(codeOf(await sealRecord(sealer, { ...record, sealed: 1 }, ["id"], binding))).toBe(
    "sealed_json_value_invalid",
  )
})

test("暗号化し直すと今の鍵の識別子の封筒になり、古い鍵が無くても同じ値で開ける", async () => {
  const old = randomKey()
  const before = JsonSealer.fromEnv(keysOf({ "1": old }), "EXAMPLE_KEYS")
  const sealed = (await before.seal(value, binding)) as SealedEnvelope
  const rotated = JsonSealer.fromEnv(keysOf({ "1": old, "2": randomKey() }), "EXAMPLE_KEYS")
  const next = await resealEnvelope(rotated, sealed, binding)
  if (next instanceof Error) {
    throw next
  }
  expect(next.kid).toBe(2)
  expect(next.iv).not.toBe(sealed.iv)
  expect(await rotated.open(next, binding)).toEqual(value)
  // 別の行に結び付けた封筒としては開けない。
  expect(codeOf(await rotated.open(next, { ...binding, id: "record-2" }))).toBe(
    "sealed_json_open_failed",
  )
})

test("今の鍵が元の鍵より新しくないか、元の鍵が無いか、封筒が崩れていれば暗号化し直さない", async () => {
  const sealer = JsonSealer.fromEnv(keysOf({ "1": randomKey() }), "EXAMPLE_KEYS")
  const sealed = (await sealer.seal(value, binding)) as SealedEnvelope
  expect(codeOf(await resealEnvelope(sealer, sealed, binding))).toBe("sealed_json_key_not_newer")
  const newer = JsonSealer.fromEnv(keysOf({ "2": randomKey() }), "EXAMPLE_KEYS")
  expect(codeOf(await resealEnvelope(newer, sealed, binding))).toBe("sealed_json_key_unknown")
  expect(codeOf(await resealEnvelope(sealer, { ...sealed, extra: 1 }, binding))).toBe(
    "sealed_json_envelope_invalid",
  )
  // 鍵の識別子を下げる向きにも暗号化し直さない。
  const higher = JsonSealer.fromEnv(keysOf({ "1": randomKey(), "3": randomKey() }), "EXAMPLE_KEYS")
  const third = (await higher.seal(value, binding)) as SealedEnvelope
  expect(third.kid).toBe(3)
  expect(codeOf(await resealEnvelope(higher, third, binding))).toBe("sealed_json_key_not_newer")
})

test("新しい封筒を開いた値が元の値と違えば、暗号化し直した封筒を返さない", async () => {
  const old = randomKey()
  const before = JsonSealer.fromEnv(keysOf({ "1": old }), "EXAMPLE_KEYS")
  const rotated = JsonSealer.fromEnv(keysOf({ "1": old, "2": randomKey() }), "EXAMPLE_KEYS")
  const sealed = (await before.seal(value, binding)) as SealedEnvelope
  // 封を替える途中で値を変える偽物。データベースは封筒を開けないので、ここで止める。
  const altered: JsonSealerPort = {
    open: (envelope, at) => rotated.open(envelope, at),
    seal: (input, at) => rotated.seal({ ...(input as object), body: "Altered." }, at),
  }
  expect(codeOf(await resealEnvelope(altered, sealed, binding))).toBe("sealed_json_reseal_mismatch")
})
