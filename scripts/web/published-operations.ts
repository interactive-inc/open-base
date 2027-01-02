/**
 * 入口を持たず、配備を運用する人や導入先が直接呼ぶ公開操作。値は残す理由。
 * 使われていないコードを残すための一覧ではない。使い方が文書にあり、代わりの手段が無いものだけを登録する。
 */
export const publishedOperations: ReadonlyMap<string, string> = new Map([
  [
    "packages/core/src/contexts/work/task/domain/values/work-lease.value.ts",
    "複数端末が同じ作業を取り合う導入先が、担当と期限、実行と世代を照合する",
  ],
  [
    "packages/core/src/contexts/company/procedure/domain/values/permission-check-summary.value.ts",
    "権限を点検する導入先が、期待値、検査結果と鮮度から保存を止める条件と要確認の内訳を得る",
  ],
  [
    "packages/core/src/contexts/messaging/notification/interface/operations/broadcast-system-message.ts",
    "導入先の認可済みの一斉送信で、対象の人とAIの宛先を初回に固定する",
  ],
  [
    "packages/core/src/contexts/delivery/project/domain/values/project-role-budget.value.ts",
    "案件ごとに役割を設定する導入先が役割別の予定と実績、残り時間を計算する",
  ],
  [
    "packages/core/src/contexts/collection/collection/domain/values/report-access.value.ts",
    "複数の台帳で集計定義を共有する導入先が実行時の権限と対象者の範囲を照合する",
  ],
  [
    "packages/core/src/contexts/collection/collection/domain/values/report-definition.value.ts",
    "集計条件を本人用と共有用に分けて保存する導入先が公開範囲、版と変更の権限を照合する",
  ],
  [
    "packages/core/src/contexts/messaging/notification/interface/operations/mcp-event-service.ts",
    "導入先の認証済みMCP入口が購読と配信を運用する",
  ],
  [
    "packages/core/src/contexts/work/task/interface/queries/task-mcp-event-source.ts",
    "導入先のMCP入口が本人宛てタスクイベントを提供する",
  ],
  [
    "packages/core/src/contexts/billing/billing/domain/values/installment-schedule.value.ts",
    "請求の回数と間隔から台帳に渡す前の予定を作る。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/billing/revenue/domain/values/revenue-allocation.value.ts",
    "一つの明細を複数の案件に計上する際に残額を求める。使い方は Core の README にある",
  ],
  [
    "packages/core/src/lib/performance-fields.ts",
    "性能イベントを送るアダプターが自由記述や送信対象外の属性を除く。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/audit/audit/domain/values/backup-policy.value.ts",
    "バックアップの監視が日付と取得対象を照合する。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/attachment/attachment/domain/services/attachment-integrity.service.ts",
    "添付の受け取り、復元後の検査とバックアップで照合結果を判定する。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/sales/order/domain/values/order-progress.value.ts",
    "受注と会計の集計を別々に管理するアプリが残額を求める。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/messaging/notification/domain/values/inbound-report-policy.value.ts",
    "メールの受け口が、添付付きレポートを保存する前に呼ぶ。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/company/procedure/domain/services/company-permission-check.service.ts",
    "組織別に権限を点検する導入先が、現在と変更案に同じ検査を適用する。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/access/identity/domain/values/agent-heartbeat-policy.value.ts",
    "端末やエージェントの稼働を監視する導入先が、報告期限と読み取り期間を同じ条件で求める。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/attachment/attachment/domain/values/attachment-parts.value.ts",
    "分割転送を受け付ける導入先が、受領記録から再送する範囲を求める。使い方は Core の README にある",
  ],
  [
    "packages/core/src/contexts/access/authorization/interface/queries/authorize-delegated-role-change.ts",
    "ロール管理の委任を持つ導入先が、変更の前と保存のバッチで本人、所属、委任範囲を確かめる",
  ],
  [
    "packages/core/src/contexts/whistleblowing/whistleblowing/interface/operations/whistleblowing-content-reseal.ts",
    "通報の中身の鍵を替えるとき、配備を運用する人が呼ぶ",
  ],
  [
    "packages/core/src/contexts/safety/health/interface/operations/health-record-reseal.ts",
    "健康の記録の鍵を替えるとき、配備を運用する人が呼ぶ",
  ],
  [
    "packages/core/src/contexts/party/screening/interface/queries/is-party-cleared.ts",
    "相手の確認が済むまで取引を進めない導入先が、結果を読めない人の操作で、済んでいるかだけを確かめる",
  ],
  [
    "packages/core/src/contexts/contract/signature/interface/queries/is-signature-completed.ts",
    "署名が済むまで契約の締結や受注に進まない導入先が、その版への署名が済んでいるかだけを確かめる",
  ],
  [
    "packages/core/src/contexts/attachment/attachment/application/scan-attachment.ts",
    "検査器を後から構成した配備が、預かり済みの添付を検査し直す",
  ],
  [
    "apps/web/src/worker/audit-archive.ts",
    "監査の外部保管を、別の非公開のサービスとして配備するときの本体",
  ],
])
