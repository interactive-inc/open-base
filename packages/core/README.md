# Core

各contextの編集時は `packages/core/src/README.md` と対応するcontextの規約も適用する。パスはリポジトリのルートを基準とする。

本番コードはappsのモジュールを参照しない。HTTPやMCPの処理は各アプリに置く。新しいソースを追加するときはWeb側の所有境界検査とテストの対象に含まれることを確認する。

## 参照のしかた

アプリとscriptsはcoreをpackage名で参照する。`package.json` の exports はsrcの構造を写し、`@open-base/core/<分類>/...` は `src/contexts/<分類>/...`、`@open-base/core/lib/...` は `src/lib/...`、`@open-base/core/database/...` は `src/database/...` のファイルを指す。exports が `.ts` を補うため拡張子は書かない。ディレクトリの `index.ts` には解決しないため、ファイルまでの経路を書く。

core内は `@/` でcoreのsrcを参照する。coreのテストに限り、`@/`、`@system/test/*`、`@tests/*` でwebのテスト補助も使える。

webとscriptsの `@/` はwebのsrcを指す。ただし型検査は一つのpathsでcoreの内部の `@/` も解決するため、`apps/web/tsconfig.json` の `@/*` にはcoreのsrcを残している。webとscriptsからcoreへ `@/` で届く参照は `scripts/web/check-context-boundaries.ts` が拒否する。
