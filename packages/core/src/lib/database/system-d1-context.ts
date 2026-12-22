/** D1の接続だけを持つ入口。バッチやテストのように、リクエストの実行環境が無い呼び出し元が渡す。 */
export type SystemD1Context = Readonly<{
  env: Readonly<{ DB: D1Database }>
}>
