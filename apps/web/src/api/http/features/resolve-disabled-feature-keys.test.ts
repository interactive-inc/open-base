import { expect, test } from "vitest"
import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { namedOnlyFeatures } from "@/api/http/features/named-only-features"
import { featurePrerequisites } from "@/api/http/features/feature-prerequisites"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { PERMISSION_CATALOG } from "@/api/http/permissions/permission.catalog"
import { readdirSync } from "node:fs"
import { resolve } from "node:path"

const featureKeys = Object.keys(featureRouteRegistry)

test("機能キーは業務の集約の名前と一致する", () => {
  const root = resolve(import.meta.dirname, "../../../../../../packages/core/src/contexts")
  const foundation = new Set(["access", "approval", "attachment", "audit", "company", "messaging"])
  const contexts = new Set(
    readdirSync(root, { withFileTypes: true })
      .filter((area) => area.isDirectory() && !foundation.has(area.name))
      .flatMap((area) => readdirSync(resolve(root, area.name))),
  )
  expect(featureKeys.filter((key) => !contexts.has(key))).toEqual([])
  expect(new Set(featureKeys).size).toBe(featureKeys.length)
})

test("権限の機能キーと前提の機能は登録済みの機能キーだけを使う", () => {
  const registered = new Set(featureKeys)
  const used = [
    ...PERMISSION_CATALOG.flatMap((entry) => (entry.featureKey === null ? [] : [entry.featureKey])),
    ...Object.entries(featurePrerequisites).flat(2),
  ]
  expect(used.filter((key) => !registered.has(key))).toEqual([])
})

test("opt-inの機能は指定したものだけ有効になり、未知のキーは無視する", () => {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: "counterparty, offering,unknown",
  })
  expect(disabled).not.toContain("counterparty")
  expect(disabled).not.toContain("offering")
  expect(disabled).toContain("project")
  expect(disabled).toContain("review")
})

test("何も挙げなければ全て無効で、allは漏れたら取り消せない機能だけを残す", () => {
  for (const enabledOptInApps of [undefined, "", "none"]) {
    expect(resolveDisabledFeatureKeys({ enabledOptInApps })).toEqual(featureKeys)
  }
  expect(resolveDisabledFeatureKeys({ enabledOptInApps: "all" }).toSorted()).toEqual(
    [...namedOnlyFeatures].toSorted(),
  )
  expect(resolveDisabledFeatureKeys({ enabledOptInApps: "all, health" })).not.toContain("health")
  expect(featureKeys).toEqual(expect.arrayContaining([...namedOnlyFeatures]))
})

test("前提の機能が無効なら、指定しても無効にする", () => {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: "contact,order,booking,equipment",
  })
  expect(disabled).toEqual(expect.arrayContaining(["contact", "order", "quotation"]))
  expect(disabled).not.toContain("booking")
  expect(disabled).not.toContain("equipment")
})

test("前提の機能を全て有効にすれば依存する機能も有効になる", () => {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: "opportunity,activity,quotation,order",
  })
  expect(
    disabled.filter((key) => ["opportunity", "activity", "quotation", "order"].includes(key)),
  ).toEqual([])
})
