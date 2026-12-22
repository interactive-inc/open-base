import {
  contextsRoot,
  coreRoot,
  webRoot,
  owners,
  routeOwner,
  composed,
  httpOwners,
  sharedCompanyLibraries,
} from "./ownership"
import { isCorePackageSpecifier, toCoreSourceSpecifier } from "./core-specifier"
import { readModuleReferences } from "./module-references"
import { globSync } from "node:fs"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"

const PROJECT_ROOT = resolve(webRoot, "..")
const GENERATED_DIRECTORIES = new Set(["node_modules", "dist", ".wrangler", "test-results"])
const CONTEXT_LAYERS = ["domain", "application", "infrastructure", "interface"] as const
/** webのsrc直下。所有者を隠すcompositionやplatform、layerだけのrootを作らない。 */
const WEB_ROOT_ENTRIES = new Set([
  "api",
  "auth.ts",
  "bindings.ts",
  "db",
  "index.ts",
  "lib",
  "mcp",
  "routes",
  "worker",
])
const API_ROOT_DIRECTORIES = new Set(["error-response", "http", "routes", "scheduled"])
const API_ROOT_FILES = new Set([
  "app-base.ts",
  "app.ts",
  "database-middleware.ts",
  "route-operations.ts",
  "runtime-app.ts",
])
/**
 * src/lib直下で許可する技術責務。業務・System・Company・API compositionの語彙を持つ
 * ディレクトリは依存を持たない純粋関数でも所有者があるため、所有contextかAPI rootへ置く。
 */
const LIB_ROOT_DIRECTORIES = new Set(["crypto", "d1", "database", "http", "validation"])
const LIB_ROOT_FILES = new Set([
  "errors.ts",
  "half-open-period.ts",
  "half-open-period.test.ts",
  "utils.ts",
  "utils.test.ts",
])
type ContextBoundaryViolation = Readonly<{
  file: string
  reason: string
}>

function isTestFile(file: string): boolean {
  return /\.(?:test|test-support|spec)\.tsx?$/.test(file)
}

export function inspectContextLibraryContract(
  resourcePath: string,
  hasDocumentation: boolean,
  hasDirectTest: boolean,
): ContextBoundaryViolation[] {
  const violations: ContextBoundaryViolation[] = []

  if (!hasDocumentation) {
    violations.push({
      file: resourcePath,
      reason: "context直下のlibraryはREADME.mdに責務・対象外・公開入口・検証方法を記載してください",
    })
  }

  if (!hasDirectTest) {
    violations.push({
      file: resourcePath,
      reason: "context直下のlibraryはlibraryを直接実行するテストを少なくとも1つ置いてください",
    })
  }

  return violations
}

function containsDirectLibraryTest(directory: string): boolean {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)

    if (entry.isDirectory() && containsDirectLibraryTest(path)) {
      return true
    }
    if (entry.isFile() && isTestFile(entry.name)) {
      return true
    }
  }

  return false
}

function collectContextLibraryContractViolations(): ContextBoundaryViolation[] {
  const violations: ContextBoundaryViolation[] = []

  for (const name of owners) {
    const libraryRoot = resolve(contextsRoot, name, "lib")
    if (!existsSync(libraryRoot)) {
      continue
    }

    for (const resourceEntry of readdirSync(libraryRoot, { withFileTypes: true })) {
      if (!resourceEntry.isDirectory()) {
        continue
      }

      const resourceDirectory = resolve(libraryRoot, resourceEntry.name)
      const resourcePath = relative(PROJECT_ROOT, resourceDirectory)
      violations.push(
        ...inspectContextLibraryContract(
          resourcePath,
          existsSync(resolve(resourceDirectory, "README.md")),
          containsDirectLibraryTest(resourceDirectory),
        ),
      )
    }
  }

  return violations
}

export function inspectSourceOrganization(
  file: string,
  sourceText: string,
): ContextBoundaryViolation[] {
  const normalized = file.replaceAll("\\", "/")
  const sourceFile = ts.createSourceFile(
    normalized,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    normalized.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const violations: ContextBoundaryViolation[] = []

  if (
    sourceFile.statements.some(
      (statement) => ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined,
    )
  ) {
    violations.push({ file, reason: "re-exportは禁止です。定義元を直接importしてください" })
  }

  if (isTestFile(normalized) || normalized.endsWith(".d.ts")) {
    return violations
  }

  if (/\/errors\//.test(normalized) || /(?:^|\/)[^/]+\.errors?\.tsx?$/.test(normalized)) {
    violations.push({
      file,
      reason: "Error定義はerrors/や*.error.tsへ分割せず、所有単位のerrors.tsへまとめてください",
    })
  }

  const definitions = sourceFile.statements.flatMap((statement) => {
    if (
      (ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.name !== undefined &&
      /(?:Error|Exception)$/.test(statement.name.text)
    ) {
      return [statement.name.text]
    }

    return []
  })

  if (!normalized.endsWith("/errors.ts") && definitions.length > 0) {
    violations.push({
      file,
      reason: `失敗型とError classは所有単位のerrors.tsへまとめてください: ${definitions.join(", ")}`,
    })
  }

  return violations
}

export function inspectApiRootPath(file: string): ContextBoundaryViolation[] {
  const normalized = file.replaceAll("\\", "/")
  const match = normalized.match(/(?:^|\/)src\/api\/(.+)$/)

  if (match === null) {
    return []
  }

  const relativePath = match[1]
  if (relativePath === undefined) {
    return []
  }

  const segments = relativePath.split("/")
  const rootEntry = segments[0]

  if (segments.length === 1) {
    return rootEntry !== undefined && API_ROOT_FILES.has(rootEntry)
      ? []
      : [{ file, reason: `API root直下に配置できないファイルです: ${relativePath}` }]
  }

  if (rootEntry === undefined || !API_ROOT_DIRECTORIES.has(rootEntry)) {
    return [{ file, reason: `API rootの責務外ディレクトリです: ${rootEntry ?? relativePath}` }]
  }

  const dddLayer = segments
    .slice(1, -1)
    .find((segment) => CONTEXT_LAYERS.some((layer) => layer === segment))

  return dddLayer === undefined
    ? []
    : [
        {
          file,
          reason: `API rootにDDD layer ${dddLayer} を作らず、所有contextへ配置してください`,
        },
      ]
}

export function inspectLibPath(file: string): ContextBoundaryViolation[] {
  const normalized = file.replaceAll("\\", "/")
  const match = normalized.match(/(?:^|\/)src\/lib\/(.+)$/)

  if (match === null) {
    return []
  }

  const relativePath = match[1]
  if (relativePath === undefined) {
    return []
  }

  const segments = relativePath.split("/")
  const rootEntry = segments[0]

  if (segments.length === 1) {
    return rootEntry !== undefined && LIB_ROOT_FILES.has(rootEntry)
      ? []
      : [
          {
            file,
            reason: `lib直下に配置できないファイルです。所有contextかAPI rootへ置いてください: ${relativePath}`,
          },
        ]
  }

  return rootEntry !== undefined && LIB_ROOT_DIRECTORIES.has(rootEntry)
    ? []
    : [
        {
          file,
          reason: `lib の技術責務外ディレクトリです。所有contextかAPI rootへ置いてください: ${rootEntry ?? relativePath}`,
        },
      ]
}

function canUse(source: string, target: string) {
  if (source === target || target.startsWith("system/") || target === "system") {
    return true
  }
  if (source.startsWith("system/") || source === "system") {
    return false
  }
  if (target.startsWith("company/") || target === "company") {
    return true
  }
  return false
}

/**
 * 業務の入口は、ほかの業務の公開した照会と操作を組み立ててよい。上の業務に使われているかを読んで真偽で渡すため、
 * 向きは問わない。業務の間の向きは check-domain-boundaries がcoreで調べる。
 */
function isComposedByRoute(source: string, module: string) {
  return (
    !/^(?:system|company)(?:\/|$)/.test(source) &&
    /^[^/]+\/[^/]+\/interface\/(?:queries|operations)\//.test(module)
  )
}

/** webのHTTP入口とlibの依存を調べる。core内の依存は check-domain-boundaries が調べる。 */
export function inspectImports(file: string, text: string, owner: string | null) {
  const { references, unresolved } = readModuleReferences(file, text)
  const errors: ContextBoundaryViolation[] = unresolved.map((reason) => ({ file, reason }))
  function deny(reason: string) {
    errors.push({ file, reason })
  }
  for (const { specifier: ref } of references) {
    const path = toCoreSourceSpecifier(ref).replace(/\.[jt]sx?$/, "")
    const module = path.replace(/^@\/(?:contexts\/)?/, "")
    const [category, name, layer, part] = module.split("/")
    if (
      module === "company/revision/interface/operations/open-company-revision-repository" ||
      module === "company/revision/interface/operations/open-company-resource-journal" ||
      module === "company/revision/infrastructure/adapters/core/company-resource-journal.adapter" ||
      module === "company/revision/infrastructure/repositories/company-revision.repository"
    ) {
      deny("台帳への書き込みは業務の検証を通してください: " + ref)
    }
    if (owner !== "api" && path.startsWith(".")) {
      deny("所有境界を迂回する相対import: " + ref)
    }
    if (
      category === "database" &&
      !(owner === "api" && isCorePackageSpecifier(ref) && module === "database/schema") &&
      !(
        owner &&
        module.startsWith("database/schema/") &&
        (owner === "api" || canUse(owner, [layer, part].join("/")))
      )
    ) {
      deny("所有元の公開操作を使ってください: " + ref)
    }
    if (owner === null && /^@\/(?:api|routes|bindings)(?:\/|$)/.test(path)) {
      deny("共通処理からHTTPへの依存: " + ref)
    }
    if (owner?.startsWith("system") && path === "@/bindings") {
      deny("Systemから製品全体の実行環境への依存: " + ref)
    }
    if (owner !== null && owner !== "api" && category === "api" && name !== "http") {
      deny("HTTP合成への逆依存: " + ref)
    }
    const target =
      category === "lib"
        ? httpOwners[name]
        : category === "routes"
          ? routeOwner(name)
          : owners.find((o) => o === category + "/" + name)
    if (!target) {
      continue
    }
    if (
      !owner ||
      (owner !== "api" && !canUse(owner, target) && !isComposedByRoute(owner, module))
    ) {
      deny("別の業務への依存: " + ref)
    }
    if (
      category === "company" &&
      !owner?.startsWith("company") &&
      (layer === "infrastructure" ||
        layer === "application" ||
        (layer === "lib" && !sharedCompanyLibraries.has(module)) ||
        (layer === "domain" && part === "entities"))
    ) {
      deny("会社の内部実装への依存: " + ref)
    }
  }
  return errors
}

/**
 * webとscriptsの `@/` はwebのsrcだけを指す。coreはpackage名で参照させる。
 * `vi.mock` の文字列は型検査で解決されないため、ここで確かめる。
 */
export function inspectWebSourceAlias(
  file: string,
  text: string,
  existsInWeb: (path: string) => boolean,
): ContextBoundaryViolation[] {
  const specifiers = readModuleReferences(file, text).references.map(({ specifier }) => specifier)
  function visit(node: ts.Node) {
    const mocked = getMockedModuleSpecifier(node)
    if (mocked !== null) {
      specifiers.push(mocked)
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  return specifiers
    .filter((specifier) => specifier.startsWith("@/") && !existsInWeb(specifier.slice(2)))
    .map((specifier) => ({ file, reason: "coreはpackage名で参照してください: " + specifier }))
}

const VITEST_MODULE_METHODS = new Set([
  "mock",
  "doMock",
  "unmock",
  "doUnmock",
  "importActual",
  "importMock",
])

/** `vi.mock("...")` などテストが文字列で指すmoduleを返す。 */
function getMockedModuleSpecifier(node: ts.Node): string | null {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression) ||
    !ts.isIdentifier(node.expression.expression) ||
    node.expression.expression.text !== "vi" ||
    !VITEST_MODULE_METHODS.has(node.expression.name.text)
  ) {
    return null
  }
  const argument = node.arguments[0]
  return argument !== undefined && ts.isStringLiteralLike(argument) ? argument.text : null
}

function existsInWebSource(path: string) {
  return [path, path + ".ts", path + ".tsx", path + "/index.ts"].some((candidate) => {
    const file = resolve(webRoot, candidate)
    return existsSync(file) && statSync(file).isFile()
  })
}

function collectWebSourceAliasViolations(): ContextBoundaryViolation[] {
  const violations: ContextBoundaryViolation[] = []
  for (const root of [PROJECT_ROOT, resolve(PROJECT_ROOT, "../../scripts")]) {
    for (const path of globSync("**/*.{ts,tsx}", {
      cwd: root,
      exclude: (name) => GENERATED_DIRECTORIES.has(String(name).split("/").at(-1) ?? ""),
    })) {
      const file = relative(PROJECT_ROOT, resolve(root, path))
      violations.push(
        ...inspectWebSourceAlias(
          file,
          readFileSync(resolve(root, path), "utf8"),
          existsInWebSource,
        ),
      )
    }
  }
  return violations
}

export function checkContextBoundaries() {
  const issues = [
    ...collectContextLibraryContractViolations(),
    ...collectWebSourceAliasViolations(),
  ]

  for (const root of [coreRoot, webRoot]) {
    const core = root === coreRoot
    for (const path of globSync("**/*.{ts,tsx}", { cwd: root })) {
      const file = relative(PROJECT_ROOT, resolve(root, path))
      const text = readFileSync(resolve(root, path), "utf8")
      issues.push(...inspectSourceOrganization(file, text))
      const logicalPath = core ? path.replace(/^contexts\//, "") : path
      const [category, name, layer] = logicalPath.split("/")
      if (core && category !== "lib" && category !== "database") {
        const owner = category + "/" + name
        if (
          !path.startsWith("contexts/") ||
          !owners.includes(owner) ||
          (!["lib", "test", ...CONTEXT_LAYERS].includes(layer) &&
            logicalPath !== owner + "/permissions.ts") ||
          logicalPath.split("/").includes("configuration") ||
          name === "request" ||
          name.endsWith("-compatibility")
        ) {
          issues.push({ file, reason: "未定義の所有者または層" })
        }
        continue
      }
      if (!core && !WEB_ROOT_ENTRIES.has(category)) {
        issues.push({ file, reason: "所有者の下に配置してください" })
      }
      if (!core) {
        issues.push(...inspectApiRootPath(file))
      }
      if (isTestFile(path)) {
        continue
      }
      if (category === "api") {
        issues.push(...inspectImports(file, text, "api"))
      }
      if (category === "lib") {
        const owner = core ? null : (httpOwners[name] ?? null)
        if (!owner) {
          issues.push(...inspectLibPath(file))
        }
        if (!core) {
          issues.push(...inspectImports(file, text, owner))
        }
      }
      if (category === "routes") {
        const route = path.slice("routes/".length)
        if (composed.has(route.replace(/\.ts$/, ""))) {
          continue
        }
        const owner = routeOwner(route)
        if (!owner) {
          issues.push({ file, reason: "routeの所有者が未定義です" })
        } else {
          issues.push(...inspectImports(file, text, owner))
        }
      }
    }
  }
  return issues
}
if (import.meta.main) {
  const violations = checkContextBoundaries()

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(`${violation.file}: ${violation.reason}`)
    }
    process.exit(1)
  }

  console.log("Core と HTTP の依存境界を確認しました")
}
