import { existsSync, globSync, readFileSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"
import corePackage from "../../packages/core/package.json"
import { readModuleReferences } from "./module-references"
import { publishedOperations } from "./published-operations"

const repositoryRoot = resolve(import.meta.dirname, "../..")

const isTest = (file: string) =>
  /\.test(?:-support)?\.tsx?$|\/tests?\/|\/scripts\/test-http\.ts$/.test(file)

/** 実行の起点。設定ファイル、Workerと手元のMCP、CLI、`package.json` から呼ぶスクリプト。 */
const ENTRIES = [
  "*.config.ts",
  "{apps,packages}/*/*.config.ts",
  "oxlint/**/*.{ts,js}",
  "apps/web/src/index.ts",
  "apps/web/local-mcp.ts",
  "apps/cli/index.ts",
  "apps/web/src/mcp/tests/support/stdio.ts",
  "apps/web/tests/d1/support/*.preload.ts",
  "apps/web/tests/system/product-worker-entry.test-support.ts",
  "examples/**/*.ts",
  "scripts/web/check-unused-code.ts",
]

function listSources(): string[] {
  return globSync("{apps,packages,scripts,oxlint,examples}/**/*.ts", {
    cwd: repositoryRoot,
    exclude: (path) => /(?:^|\/)(?:node_modules|dist|\.wrangler)$/.test(String(path)),
  })
    .filter((file) => !file.endsWith(".d.ts"))
    .map((file) => resolve(repositoryRoot, file))
}

/** `package.json` のscriptsから起動するスクリプト。 */
function listScriptEntries(): string[] {
  return ["package.json", "apps/web/package.json", "packages/core/package.json"].flatMap((file) =>
    [
      ...readFileSync(resolve(repositoryRoot, file), "utf8").matchAll(/scripts\/web\/[\w-]+\.ts/g),
    ].map((match) => resolve(repositoryRoot, match[0])),
  )
}

/** importの書き方を実ファイルへ直す。外部のpackageは null。 */
export function resolveModule(from: string, specifier: string): string | null {
  const base = toBase(from, specifier)
  if (base === null) {
    return null
  }
  const candidates = [base, `${base}.ts`, `${base}.tsx`, resolve(base, "index.ts")]
  return candidates.find((path) => /\.tsx?$/.test(path) && existsSync(path)) ?? null
}

function toBase(from: string, specifier: string): string | null {
  if (specifier.startsWith(".")) {
    return resolve(dirname(from), specifier)
  }
  const core = `${corePackage.name}/`
  if (specifier.startsWith(core)) {
    const path = specifier.slice(core.length)
    return resolve(
      repositoryRoot,
      "packages/core/src",
      /^(?:lib|database)\//.test(path) ? path : `contexts/${path}`,
    )
  }
  if (specifier === "web/app") {
    return resolve(repositoryRoot, "apps/web/src/api/app.ts")
  }
  if (specifier.startsWith("@/")) {
    const root = from.includes("/apps/cli/") ? "apps/cli" : "apps/web/src"
    return resolve(repositoryRoot, root, specifier.slice(2))
  }
  if (specifier.startsWith("@tests/")) {
    return resolve(repositoryRoot, "apps/web/tests", specifier.slice(7))
  }
  return null
}

type Module = Readonly<{ file: string; imports: ReadonlySet<string> }>

/** 型の参照も含め、同じファイルに戻る経路を示す。既に読み終えた依存先はたどり直さない。 */
export function findImportCycles(
  modules: ReadonlyMap<string, Module>,
  production: readonly string[],
) {
  const pending = new Set(production)
  const path = new Map<string, number>()
  const cycles: string[][] = []

  function visit(file: string) {
    const start = path.get(file)
    if (start !== undefined) {
      cycles.push([...Array.from(path.keys()).slice(start), file])
      return
    }
    if (!pending.delete(file)) {
      return
    }

    path.set(file, path.size)
    for (const dependency of modules.get(file)?.imports ?? []) {
      visit(dependency)
    }
    path.delete(file)
  }

  for (const file of pending) {
    visit(file)
  }
  return cycles
}

/** 起点からたどれるファイル。 */
export function reach(
  modules: ReadonlyMap<string, Module>,
  entries: Iterable<string>,
): Set<string> {
  const reached = new Set<string>()
  const pending = [...entries]
  while (pending.length > 0) {
    const file = pending.pop()
    if (file === undefined || reached.has(file)) {
      continue
    }
    reached.add(file)
    pending.push(...(modules.get(file)?.imports ?? []))
  }
  return reached
}

/**
 * ほかのファイルから使われていない公開の宣言と、どこからも名前で呼ばれないクラスのメソッド。
 * ファイルの中で使う宣言は、試験が直接確かめるために公開してよい。試験だけが使う宣言は使われていないとみなす。
 */
export function findUnusedDeclarations(program: ts.Program, live: ReadonlySet<string>) {
  const checker = program.getTypeChecker()
  const used = new Set<ts.Node>()
  const tested = new Set<ts.Node>()
  const local = new Set<ts.Node>()
  const accessed = new Set<string>()
  const calledMembers = new Set<ts.Node>()
  const unused: { file: string; name: string }[] = []

  const markModule = (target: Set<ts.Node>, symbol: ts.Symbol | undefined): void => {
    for (const it of symbol ? checker.getExportsOfModule(symbol) : []) {
      it.declarations?.forEach((declaration) => target.add(declaration))
    }
  }
  const visit = (source: ts.SourceFile, target: Set<ts.Node>, node: ts.Node): void => {
    // 名前空間のimportと動的importは、公開する宣言の全てを使うとみなす。
    if (ts.isNamespaceImport(node)) {
      const symbol = checker.getSymbolAtLocation(node.name)
      markModule(target, symbol && checker.getAliasedSymbol(symbol))
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const specifier = node.arguments[0]
      markModule(target, specifier && checker.getSymbolAtLocation(specifier))
    }
    if (target === used && (ts.isIdentifier(node) || ts.isStringLiteralLike(node))) {
      const members = checker.getSymbolAtLocation(node)?.declarations?.filter(isMember) ?? []
      members
        .filter((member) => !isInside(node, member))
        .forEach((member) => calledMembers.add(member))
      // 型を経由した呼び出しは宣言をたどれないので、同じ名前のメソッドを全て使うとみなす。
      if (members.length === 0) {
        accessed.add(node.text)
      }
    }
    if (ts.isIdentifier(node)) {
      let symbol = checker.getSymbolAtLocation(node)
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
        symbol = checker.getAliasedSymbol(symbol)
      }
      for (const declaration of symbol?.declarations ?? []) {
        if (declaration.getSourceFile() !== source) {
          target.add(declaration)
        } else if (!isInside(node, declaration)) {
          local.add(declaration)
        }
      }
    }
    ts.forEachChild(node, (child) => visit(source, target, child))
  }
  const sources = program.getSourceFiles().filter((source) => live.has(source.fileName))
  for (const source of sources) {
    visit(source, used, source)
  }
  for (const source of program.getSourceFiles()) {
    if (
      !live.has(source.fileName) &&
      isTest(source.fileName) &&
      source.fileName.startsWith(repositoryRoot)
    ) {
      visit(source, tested, source)
    }
  }
  for (const source of sources) {
    if (isTest(source.fileName) || source.fileName.includes("/scripts/")) {
      continue
    }
    for (const statement of source.statements) {
      for (const declaration of exportedDeclarations(statement)) {
        const kept = used.has(declaration) || (local.has(declaration) && tested.has(declaration))
        const name = ts.getNameOfDeclaration(declaration)?.getText(source)
        if (name !== undefined && !kept) {
          unused.push({ file: source.fileName, name })
        }
      }
      for (const member of ts.isClassDeclaration(statement) ? statement.members : []) {
        if (
          isMember(member) &&
          ts.isIdentifier(member.name) &&
          !calledMembers.has(member) &&
          !accessed.has(member.name.text)
        ) {
          const owner = ts.isClassDeclaration(statement) ? statement.name?.text : undefined
          unused.push({ file: source.fileName, name: `${owner ?? "class"}.${member.name.text}` })
        }
      }
    }
  }
  return unused
}

function isMember(node: ts.Node): node is ts.MethodDeclaration | ts.GetAccessorDeclaration {
  return (
    (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node)) &&
    ts.isClassDeclaration(node.parent)
  )
}

function isInside(node: ts.Node, ancestor: ts.Node): boolean {
  for (let current: ts.Node | undefined = node; current; current = current.parent) {
    if (current === ancestor) {
      return true
    }
  }
  return false
}

function exportedDeclarations(statement: ts.Statement): ts.Declaration[] {
  if (
    !ts.canHaveModifiers(statement) ||
    !ts.getModifiers(statement)?.some((it) => it.kind === ts.SyntaxKind.ExportKeyword)
  ) {
    return []
  }
  if (ts.isVariableStatement(statement)) {
    return [...statement.declarationList.declarations]
  }
  return [statement as unknown as ts.Declaration]
}

/**
 * どこからも使われていないコードを探す。
 *
 * - 本番の起点（Worker、CLI、スクリプト）からたどれないファイル。試験だけが使うものも数える。
 * - 起点からたどれるファイルの中で、ほかのファイルが使わない公開の宣言と、呼ばれないメソッド。
 *
 * 入口を持たず、配備を運用する人が呼ぶ公開操作は `published-operations.ts` に理由とともに登録する。
 */
function main(): void {
  const modules = new Map<string, Module>()
  for (const file of listSources()) {
    const references = readModuleReferences(file, readFileSync(file, "utf8")).references
    const imports = references.flatMap((it) => resolveModule(file, it.specifier) ?? [])
    modules.set(file, { file, imports: new Set(imports) })
  }
  const entries = [
    ...ENTRIES.flatMap((pattern) => globSync(pattern, { cwd: repositoryRoot })).map((file) =>
      resolve(repositoryRoot, file),
    ),
    ...listScriptEntries(),
    ...[...publishedOperations.keys()].map((file) => resolve(repositoryRoot, file)),
  ]
  const roots = new Set(entries)
  const live = reach(modules, roots)
  const production = [...modules.keys()].filter((file) => !isTest(file))
  const dead = production.filter((file) => !live.has(file))
  const tests = [...modules.keys()].filter((file) => file.endsWith(".test.ts"))
  const supported = reach(modules, tests)
  const deadSupport = [...modules.keys()].filter(
    (file) => isTest(file) && !supported.has(file) && !live.has(file),
  )

  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    resolveJsonModule: true,
    noEmit: true,
    types: ["node", "@cloudflare/workers-types"],
    typeRoots: [resolve(repositoryRoot, "node_modules/@types")],
  }
  // `@/` の指す先はimportする側のpackageで変わるので、解決を自分で行う。
  const host = ts.createCompilerHost(options)
  host.resolveModuleNameLiterals = (literals, from) =>
    literals.map(({ text }) => {
      const file = resolveModule(from, text)
      return file === null
        ? ts.resolveModuleName(text, from, options, host)
        : { resolvedModule: { resolvedFileName: file, extension: ts.Extension.Ts } }
    })
  const program = ts.createProgram([...new Set([...live, ...supported])], options, host)
  const unused = findUnusedDeclarations(program, live).filter((it) => !roots.has(it.file))

  const lines = [
    ...findImportCycles(modules, production).map(
      (path) => "循環参照 " + path.map((file) => relative(repositoryRoot, file)).join(" → "),
    ),
    ...dead.map((file) => `${relative(repositoryRoot, file)}: どこからも使われていません`),
    ...deadSupport.map((file) => `${relative(repositoryRoot, file)}: 使う試験がありません`),
    ...unused.map(
      (it) => `${relative(repositoryRoot, it.file)}: ${it.name} はほかから使われていません`,
    ),
  ]
  if (lines.length > 0) {
    console.error(lines.toSorted().join("\n"))
    console.error(`未使用のコードまたは循環参照が ${lines.length} 件あります`)
    process.exit(1)
  }
  console.log(`未使用のコードと循環参照が無いことを ${modules.size} ファイルで確認しました`)
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  main()
}
