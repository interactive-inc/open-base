import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { namedOnlyFeatures } from "@/api/http/features/named-only-features"
import { featurePrerequisites } from "@/api/http/features/feature-prerequisites"

type Props = {
  enabledOptInApps: string | undefined
}

/** カンマ区切りの機能キーを集合にする。未知のキーは無視する（typo は既定側に倒れる）。 */
function toFeatureKeySet(raw: string): ReadonlySet<string> {
  return new Set(
    raw
      .split(",")
      .map((key) => key.trim())
      .filter((key) => key.length > 0),
  )
}

/**
 * 環境変数から、無効な機能キーの一覧を解決する。
 * 業務の機能は既定で無効で、ENABLED_OPT_IN_APPS に挙げたキーだけを有効にする。`all` は、漏れたら取り消せない記録を
 * 持つ機能（namedOnlyFeatures）を除く全て。除いた機能も使うときは `all,health` のように並べる。
 * 前提の機能が無効な機能も無効にする（featurePrerequisites）。
 */
export function resolveDisabledFeatureKeys(props: Props): ReadonlyArray<string> {
  const enabledKeys = toFeatureKeySet(props.enabledOptInApps ?? "")

  const disabledKeys = Object.keys(featureRouteRegistry).filter(
    (key) => !enabledKeys.has(key) && (!enabledKeys.has("all") || namedOnlyFeatures.has(key)),
  )

  let changed = true
  while (changed) {
    changed = false
    for (const [featureKey, prerequisites] of Object.entries(featurePrerequisites)) {
      if (
        disabledKeys.includes(featureKey) === false &&
        prerequisites.some((prerequisite) => disabledKeys.includes(prerequisite))
      ) {
        disabledKeys.push(featureKey)
        changed = true
      }
    }
  }

  return disabledKeys
}
