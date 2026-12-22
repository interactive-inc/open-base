import { owners, contextsRoot, composed } from "./ownership"
import { toCoreSourceSpecifier } from "./core-specifier"
import { globSync } from "node:fs"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"

const PROJECT_ROOT = resolve(import.meta.dirname, "../../apps/web")
const SOURCE_ROOT = resolve(PROJECT_ROOT, "src")
const systemRoots = owners
  .filter((name) => name.startsWith("system/"))
  .map((name) => resolve(contextsRoot, name))
const CONTEXT_FIRST_LAYERS = [
  "application",
  "permissions.ts",
  "domain",
  "infrastructure",
  "interface",
  "lib",
] as const
const SYSTEM_CAPABILITY_LAYERS = ["application", "infrastructure"] as const
const PRODUCT_NEUTRAL_SYSTEM_LAYERS = [
  "application",
  "permissions.ts",
  "domain",
  "interface",
  "lib",
] as const
const PRODUCT_PACKAGE_PATH = resolve(PROJECT_ROOT, "package.json")
const SYSTEM_SOURCE_PATHS = [
  ...systemRoots.flatMap((root) => CONTEXT_FIRST_LAYERS.map((layer) => resolve(root, layer))),
  resolve(SOURCE_ROOT, "lib/system"),
  resolve(SOURCE_ROOT, "routes"),
]
const PRODUCT_NEUTRAL_SYSTEM_SOURCE_PATHS = new Set([
  ...systemRoots.flatMap((root) =>
    PRODUCT_NEUTRAL_SYSTEM_LAYERS.map((layer) => resolve(root, layer)),
  ),
  resolve(SOURCE_ROOT, "lib/system"),
  resolve(SOURCE_ROOT, "routes"),
])
const FORBIDDEN_VOCABULARY =
  /\b(announcements?|billing|care|chats?|company|companies|departments?|employees?|employments?|expenses?|facilities|facility|human\s+resources?|leaves?|org|organizations?|personnel|residents?|ringi|shifts?|staff|thanks|tweets?|twit|workforces?)\b/i
const PRODUCT_MARKER = /^[a-z][a-z0-9.-]*$/
type SystemBoundaryViolation = Readonly<{
  file: string
  reason: string
}>

function normalizeVocabularyBoundaries(value: string): string {
  return value.replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2").replaceAll(/[_./:-]+/g, " ")
}

function normalizeProductMarkerBoundaries(value: string): string {
  return value.replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2").replaceAll(/[^A-Za-z0-9]+/g, " ")
}

function isModuleSpecifierLiteral(node: ts.Node): boolean {
  const parent = node.parent
  return (
    ts.isStringLiteralLike(node) &&
    parent !== undefined &&
    (((ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) &&
      parent.moduleSpecifier === node) ||
      ts.isExternalModuleReference(parent) ||
      (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)) ||
      (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword))
  )
}

function vocabularySourceOf(node: ts.Node): string | null {
  // coreのpackage名は製品の識別子を含み得るため、core内と同じ `@/...` の形で語彙を調べる。
  if (isModuleSpecifierLiteral(node) && ts.isStringLiteralLike(node)) {
    return toCoreSourceSpecifier(node.text)
  }
  return ts.isIdentifier(node) ||
    ts.isPrivateIdentifier(node) ||
    ts.isStringLiteralLike(node) ||
    ts.isTemplateLiteralToken(node) ||
    ts.isRegularExpressionLiteral(node)
    ? node.text
    : null
}

function isUnknownRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** domain / interface と同じく、層をまたいで共有する errors.ts だけは層直下に置ける。 */
const SYSTEM_CAPABILITY_ROOT_SHARED_FILES: ReadonlySet<string> = new Set([
  "errors.shared.ts",
  "errors.ts",
])

export function inspectSystemCapabilityRootEntries(
  file: string,
  entries: Iterable<Readonly<{ name: string; isDirectory: boolean }>>,
): SystemBoundaryViolation[] {
  return [...entries]
    .filter(
      (entry) =>
        !entry.isDirectory &&
        /\.tsx?$/.test(entry.name) &&
        !/\.(?:test|spec)\.tsx?$/.test(entry.name) &&
        !SYSTEM_CAPABILITY_ROOT_SHARED_FILES.has(entry.name),
    )
    .map((entry) => ({
      file: `${file}/${entry.name}`,
      reason: "System production source は機能別のディレクトリ 配下へ置いてください",
    }))
}

function inspectSystemCapabilityLayout(): SystemBoundaryViolation[] {
  const violations: SystemBoundaryViolation[] = []

  for (const SYSTEM_CONTEXT_ROOT of systemRoots) {
    for (const layer of SYSTEM_CAPABILITY_LAYERS) {
      const layerRoot = resolve(SYSTEM_CONTEXT_ROOT, layer)

      if (!existsSync(layerRoot)) {
        continue
      }

      violations.push(
        ...inspectSystemCapabilityRootEntries(
          relative(PROJECT_ROOT, layerRoot),
          readdirSync(layerRoot, { withFileTypes: true }).map((entry) => ({
            name: entry.name,
            isDirectory: entry.isDirectory(),
          })),
        ),
      )
    }
  }

  return violations
}

/**
 * System 実装1ファイルに、下位コンテキストの語彙と製品の識別子が混入していないか調べる。
 * 依存方向は core を check-domain-boundaries、webを check-context-boundaries が調べる。
 */
export function inspectSystemSource(
  file: string,
  source: string,
  forbiddenProductMarkers: ReadonlySet<string> = new Set(),
): SystemBoundaryViolation[] {
  const violations: SystemBoundaryViolation[] = []
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  let forbiddenVocabulary: string | undefined
  let forbiddenProductMarker: string | undefined

  function visit(node: ts.Node): void {
    const vocabularySource = vocabularySourceOf(node)
    const matchedVocabulary =
      vocabularySource === null
        ? undefined
        : normalizeVocabularyBoundaries(vocabularySource).match(FORBIDDEN_VOCABULARY)?.[0]
    const matchedProductMarker =
      vocabularySource === null
        ? undefined
        : [...forbiddenProductMarkers].find((marker) => {
            const normalized = normalizeProductMarkerBoundaries(vocabularySource).toLowerCase()
            const normalizedMarker = normalizeProductMarkerBoundaries(marker).toLowerCase()
            return ` ${normalized} `.includes(` ${normalizedMarker} `)
          })

    if (forbiddenVocabulary === undefined && matchedVocabulary !== undefined) {
      forbiddenVocabulary = matchedVocabulary
    }

    if (forbiddenProductMarker === undefined && matchedProductMarker !== undefined) {
      forbiddenProductMarker = matchedProductMarker
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  if (forbiddenVocabulary !== undefined) {
    violations.unshift({
      file,
      reason: `System に下位コンテキストの語彙 "${forbiddenVocabulary}" があります`,
    })
  }

  if (forbiddenProductMarker !== undefined) {
    violations.unshift({
      file,
      reason: "System core に製品固有の識別子があります",
    })
  }

  return violations
}

async function inspectSystemPath(
  path: string,
  forbiddenProductMarkers: ReadonlySet<string>,
): Promise<SystemBoundaryViolation[]> {
  if (!existsSync(path)) {
    return []
  }

  const files: string[] = []

  if (statSync(path).isDirectory()) {
    for (const file of globSync("**/*.{ts,tsx}", { cwd: path })) {
      if (
        path === resolve(SOURCE_ROOT, "routes") &&
        (!file.startsWith("system.") || composed.has(file.replace(/\.ts$/, "")))
      ) {
        continue
      }
      if (file.startsWith("test/") || file.endsWith(".test-support.ts")) {
        continue
      }
      if (!/\.(?:test|spec)\.tsx?$/.test(file)) {
        files.push(resolve(path, file))
      }
    }
  } else {
    files.push(path)
  }

  return files.flatMap((file) =>
    inspectSystemSource(
      relative(PROJECT_ROOT, file),
      readFileSync(file, "utf8"),
      forbiddenProductMarkers,
    ),
  )
}

/**
 * 製品 marker は各製品の package.json の systemProductMarkers へ自製品の分だけ宣言する。
 * 製品間で同一に保つファイルへ他製品の名前を置くと、検査そのものがその名前を公開してしまうため。
 */
export function resolveProductMarkers(
  declaredMarkers: unknown,
  extraMarkers: string | undefined,
): ReadonlySet<string> | Error {
  if (
    !Array.isArray(declaredMarkers) ||
    declaredMarkers.length === 0 ||
    !declaredMarkers.every((marker) => typeof marker === "string" && PRODUCT_MARKER.test(marker))
  ) {
    return new Error(
      "package.json の systemProductMarkers に自製品の marker を小文字英数字・ハイフン・ドットで宣言してください",
    )
  }

  const extras = (extraMarkers ?? "")
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((marker) => PRODUCT_MARKER.test(marker))

  return new Set<string>([...declaredMarkers, ...extras])
}

function readForbiddenProductMarkers(): ReadonlySet<string> | Error {
  try {
    const packageJson: unknown = JSON.parse(readFileSync(PRODUCT_PACKAGE_PATH, "utf8"))

    return resolveProductMarkers(
      isUnknownRecord(packageJson) ? packageJson.systemProductMarkers : undefined,
      process.env.SYSTEM_PRODUCT_MARKERS,
    )
  } catch {
    return new Error("package.json を解析できません")
  }
}

export async function checkSystemContextBoundary(): Promise<SystemBoundaryViolation[]> {
  const productMarkers = readForbiddenProductMarkers()
  const forbiddenProductMarkers =
    productMarkers instanceof Error ? new Set<string>() : productMarkers
  const violations: SystemBoundaryViolation[] = [
    ...(productMarkers instanceof Error
      ? [{ file: "package.json", reason: productMarkers.message }]
      : []),
    ...inspectSystemCapabilityLayout(),
  ]

  for (const path of SYSTEM_SOURCE_PATHS) {
    violations.push(
      ...(await inspectSystemPath(
        path,
        PRODUCT_NEUTRAL_SYSTEM_SOURCE_PATHS.has(path) ? forbiddenProductMarkers : new Set(),
      )),
    )
  }

  return violations
}

if (import.meta.main) {
  const violations = await checkSystemContextBoundary()

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(`${violation.file}: ${violation.reason}`)
    }
    process.exit(1)
  }

  console.log("System context に会社と製品の語彙が無いことを確認しました")
}
