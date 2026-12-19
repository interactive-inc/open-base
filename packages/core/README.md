# Core

各contextの編集時は `packages/core/src/README.md` と対応するcontextの規約も適用する。パスはリポジトリのルートを基準とする。

本番コードはappsのモジュールを参照しない。HTTPやMCPの処理は各アプリに置く。新しいソースを追加するときはWeb側の所有境界検査とテストの対象に含まれることを確認する。

## 参照のしかた

アプリとscriptsはcoreをpackage名で参照する。`package.json` の exports はsrcの構造を写し、`@open-base/core/<分類>/...` は `src/contexts/<分類>/...`、`@open-base/core/lib/...` は `src/lib/...`、`@open-base/core/database/...` は `src/database/...` のファイルを指す。exports が `.ts` を補うため拡張子は書かない。ディレクトリの `index.ts` には解決しないため、ファイルまでの経路を書く。

core内もpackage名で自分のファイルを参照する。配布する型定義に別名が残らず、利用側でも同じ名前で解決できる。`@/`、`@system/test/*`、`@tests/*` はcoreのテストがwebのテスト補助を使うときだけに使う。`tsconfig.build.json` は別名を持たないため、テスト以外のコードに別名が入ると型検査が失敗する。

webとscriptsの `@/` はwebのsrcだけを指す。webの型定義を作る `apps/web/tsconfig.build.json` だけは、coreのファイルも出力するためにpackage名をcoreのsrcへ写すpathsを持つ。
