import { expect, test } from "vitest"
import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { featurePrerequisites } from "@/api/http/features/feature-prerequisites"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { PERMISSION_CATALOG } from "@/api/http/permissions/permission.catalog"
import { readdirSync } from "node:fs"
import { resolve } from "node:path"

const featureKeys = [
  ...Object.keys(featureRouteRegistry.optIn),
  ...Object.keys(featureRouteRegistry.default),
]

test("機能キーは業務contextの名前と一致する", () => {
  const root = resolve(import.meta.dirname, "../../../../../../packages/core/src/contexts")
  const contexts = new Set(
    readdirSync(root, { withFileTypes: true })
      .filter((area) => area.isDirectory() && area.name !== "system" && area.name !== "company")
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
    disabledDefaultApps: undefined,
  })
  expect(disabled).not.toContain("counterparty")
  expect(disabled).not.toContain("offering")
  expect(disabled).toContain("project")
  expect(disabled).not.toContain("review")
})

test("allとnoneとdefaultの無効化を解決する", () => {
  expect(resolveDisabledFeatureKeys({ enabledOptInApps: "all", disabledDefaultApps: "" })).toEqual(
    [],
  )
  expect(
    resolveDisabledFeatureKeys({ enabledOptInApps: "none", disabledDefaultApps: "all" }).toSorted(),
  ).toEqual(featureKeys.toSorted())
  expect(
    resolveDisabledFeatureKeys({ enabledOptInApps: "all", disabledDefaultApps: "review" }),
  ).toEqual(["review"])
})

test("前提の機能が無効なら、指定しても無効にする", () => {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: "contact,order,booking,equipment",
    disabledDefaultApps: undefined,
  })
  expect(disabled).toEqual(expect.arrayContaining(["contact", "order", "quotation"]))
  expect(disabled).not.toContain("booking")
  expect(disabled).not.toContain("equipment")
})

test("前提の機能を全て有効にすれば依存する機能も有効になる", () => {
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: "opportunity,activity,quotation,order",
    disabledDefaultApps: undefined,
  })
  expect(
    disabled.filter((key) => ["opportunity", "activity", "quotation", "order"].includes(key)),
  ).toEqual([])
})
