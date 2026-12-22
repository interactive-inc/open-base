import corePackage from "../../packages/core/package.json"

// package名は製品の識別子を含み得るため、検査のコードに書かずpackage.jsonから読む。
const CORE_PACKAGE = corePackage.name + "/"

/** coreのpackage名で始まる参照か。 */
export function isCorePackageSpecifier(specifier: string): boolean {
  return specifier.startsWith(CORE_PACKAGE)
}

/**
 * coreのpackage名で始まる参照を、coreのsrcを写した `@/...` の形へそろえる。
 * 境界検査はcore内の `@/...` とアプリからのpackage名を同じ所有者として判定する。
 * package.json の exports と同じく、`lib` と `database` 以外の先頭はcontextの分類とみなす。
 */
export function toCoreSourceSpecifier(specifier: string): string {
  if (!isCorePackageSpecifier(specifier)) {
    return specifier
  }

  const path = specifier.slice(CORE_PACKAGE.length)

  return /^(?:lib|database)(?:\/|$)/.test(path) ? "@/" + path : "@/contexts/" + path
}
