import { afterAll } from "vitest"
import { stopLocalD1 } from "@tests/system/start-local-d1.test-support"

// 各テストファイルの後に、共有したローカルD1のworkerdと作業ディレクトリを片付ける。
afterAll(async () => {
  await stopLocalD1()
})
