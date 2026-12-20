import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"

/**
 * 健康の記録の理由、異常の所見の有無、医師の意見、就業上の措置を暗号化し、開く接続点。合成側が配備の鍵
 * （`HEALTH_RECORD_KEYS`）から作って渡す。鍵が無いか違えば、書き込みを断り、読み取りは失敗を返して平文を返さない。
 */
export type HealthRecordSealer = JsonSealerPort

/** 暗号化した項目を読み書きする文脈。 */
export type HealthRecordSealContext = Readonly<{ contents: HealthRecordSealer }>
