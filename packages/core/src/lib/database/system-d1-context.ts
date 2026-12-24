import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"

/** D1の接続だけを持つ入口。バッチやテストのように、リクエストの実行環境が無い呼び出し元が渡す。 */
export type SystemD1Context = Readonly<{
  env: Readonly<{ DB: D1Connection }>
}>
