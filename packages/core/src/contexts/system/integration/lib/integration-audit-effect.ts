/** 入口が作った監査の書き込み。業務の記録と同じバッチで保存し、ユースケースは中身を読まずに渡す。 */
export type IntegrationAuditEffect = D1PreparedStatement
