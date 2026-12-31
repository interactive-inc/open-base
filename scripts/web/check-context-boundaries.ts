import { coreRoot, webRoot, owners, routeOwner, composed, httpOwner, httpTopics } from "./ownership"
import { isCorePackageSpecifier, toCoreSourceSpecifier } from "./core-specifier"
import { readModuleReferences } from "./module-references"
import { globSync } from "node:fs"
import { existsSync, readFileSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"

const PROJECT_ROOT = resolve(webRoot, "..")
const GENERATED_DIRECTORIES = new Set(["node_modules", "dist", ".wrangler", "test-results"])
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
const API_ROOT_DIRECTORIES = new Set(["error-response", "http", "scheduled"])
const API_ROOT_FILES = new Set([
  "app-base.ts",
  "app.ts",
  "database-middleware.ts",
  "route-operations.ts",
  "runtime-app.ts",
])
/**
 * Coreの src/lib で許可する技術責務。業務・System・Company・API compositionの語彙を持つ
 * ディレクトリは依存を持たない純粋関数でも所有者があるため、所有contextかAPI rootへ置く。
 */
const LIB_ROOT_DIRECTORIES = new Set(["crypto", "d1", "database", "validation"])
const LIB_ROOT_FILES = new Set([
  "errors.ts",
  "half-open-period.ts",
  "half-open-period.test.ts",
  "utils.ts",
  "utils.test.ts",
  "release-owned-bytes.ts",
  "performance-fields.ts",
  "performance-fields.test.ts",
  "worker-error-reporting.ts",
  "worker-error-reporting.test.ts",
  "write-owned-bytes.ts",
  "write-owned-bytes.test.ts",
])
type ContextBoundaryViolation = Readonly<{
  file: string
  reason: string
}>

function isTestFile(file: string): boolean {
  return /\.(?:test|test-support|spec)\.tsx?$/.test(file)
}

/** 業務の中で許すフォルダ。種類はフォルダで、話題はファイル名で表す。話題ごとのフォルダは作らない。 */
const CONTEXT_FILE =
  /^(?:permissions\.ts|(?:domain|application|infrastructure)\/errors(?:\.test)?\.ts|(?:application|test|domain\/(?:entities|values|services)|infrastructure\/(?:repositories|adapters)|interface\/(?:queries|operations|ports))\/[^/]+)$/

/** Coreの業務のファイルが、決めたフォルダの直下にあることを調べる。 */
export function inspectContextFolder(file: string, local: string): ContextBoundaryViolation[] {
  return CONTEXT_FILE.test(local)
    ? []
    : [
        {
          file,
          reason:
            "業務のフォルダは domain、application、infrastructure、interface、test の決めた階層までです。話題ごとのフォルダを作らず、ファイル名で表してください",
        },
      ]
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

/** webの `api` と `lib` の置き場所を調べる。`api/http` は登録した話題のフォルダ一段だけに置く。 */
export function inspectWebFolder(file: string, path: string): ContextBoundaryViolation[] {
  const [root, ...rest] = path.split("/")
  if (root === "lib") {
    return rest.length === 1
      ? []
      : [{ file, reason: "lib には、どの業務にも属さない技術の部品を直下に置いてください" }]
  }
  if (root !== "api") {
    return []
  }
  const [folder, topic] = rest
  if (rest.length === 1) {
    return API_ROOT_FILES.has(folder ?? "") ? [] : [{ file, reason: "api の直下には置けません" }]
  }
  if (!API_ROOT_DIRECTORIES.has(folder ?? "")) {
    return [{ file, reason: `api に登録の無いフォルダです: ${folder}` }]
  }
  if (folder !== "http" || rest.length === 2) {
    return rest.length === 2 ? [] : [{ file, reason: "話題のフォルダをさらに分けないでください" }]
  }
  if (rest.length > 3) {
    return [{ file, reason: "話題のフォルダをさらに分けないでください" }]
  }
  return httpTopics.has(topic ?? "")
    ? []
    : [{ file, reason: `api/http に登録の無い話題です: ${topic}` }]
}

/** Coreの技術部品の置き場所。業務の語彙を持つものは、純粋な関数でも所有する業務に置く。 */
export function inspectLibPath(file: string, path: string): ContextBoundaryViolation[] {
  const segments = path.split("/")
  const entry = segments[1] ?? ""
  const placed =
    segments.length === 2
      ? LIB_ROOT_FILES.has(entry)
      : segments.length === 3 && LIB_ROOT_DIRECTORIES.has(entry)
  return placed ? [] : [{ file, reason: "lib に登録の無い置き場所です" }]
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
      module === "company/revision/interface/operations/company-resource-journal" ||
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
      category === "api" && name === "http"
        ? httpOwner(layer)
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
        layer === "lib" ||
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
  const issues = [...collectWebSourceAliasViolations()]

  for (const root of [coreRoot, webRoot]) {
    const core = root === coreRoot
    for (const path of globSync("**/*.{ts,tsx}", { cwd: root })) {
      const file = relative(PROJECT_ROOT, resolve(root, path))
      const text = readFileSync(resolve(root, path), "utf8")
      issues.push(...inspectSourceOrganization(file, text))
      const [category, name] = path.split("/")
      if (core) {
        if (category === "lib") {
          issues.push(...inspectLibPath(file, path))
        } else if (category === "contexts") {
          const [, domain, business, ...local] = path.split("/")
          issues.push(
            ...(owners.includes(`${domain}/${business}`)
              ? inspectContextFolder(file, local.join("/"))
              : [{ file, reason: "未定義の所有者です" }]),
          )
        } else if (category !== "database") {
          issues.push({ file, reason: "所有者の下に配置してください" })
        }
        continue
      }
      if (!WEB_ROOT_ENTRIES.has(category)) {
        issues.push({ file, reason: "所有者の下に配置してください" })
      }
      issues.push(...inspectWebFolder(file, path))
      if (isTestFile(path)) {
        continue
      }
      if (category === "lib") {
        issues.push(...inspectImports(file, text, null))
      }
      if (category === "api") {
        const owner = name === "http" ? httpOwner(path.split("/")[2]) : null
        issues.push(...inspectImports(file, text, owner ?? "api"))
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
