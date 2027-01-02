# 社用車

会社が使う自動車と二輪の車両の台帳の版を所有する。運転の記録と酒気帯びの確認は `safety/driving` が持ち、車両はこの台帳の識別子で指す。

## 入口

HTTPは `/api/asset/vehicles`、MCPは `list_vehicles`、`save_vehicle`、`delete_vehicle` を使う。削除の `application/delete-vehicle` は、運転の記録が車両を指しているかを入口が読んで渡す `isReferenced` を受け取る。

## 記録

- `vehicle_revisions` は登録番号、種類、名前、乗車定員、使用の本拠、所有かリースかその他と契約の参照、自動車検査証の有効期間の満了の日、自動車損害賠償責任保険と任意の保険の満了の日、状態、版の効く日を持つ。
- 登録番号は書いたまま持ち、形式を判定しない。手放していない車両どうしで最新の版の登録番号が重なれば、triggerが拒否する。
- 契約の参照は台帳の外の識別子のまま持ち、契約の中身を読まない。リースとその他は参照を持つ。
- 種類は最初の版から変えず、手放した車両には版を足さない。社用車は危険度の低い記録なので、どの版も理由を省ける（`.docs/decisions/013-low-value-records-are-loose.md`）。
- 車両は全ての版ごと消せる。読んだ最新の版を前提にする。酒気帯びの確認と運転の日誌のどれかの版が車両を指していれば、消さない（`vehicle_referenced`）。入口が `safety/driving` の `interface/queries/is-vehicle-referenced-by-driving` で読む。版の更新はtriggerが拒否する。
- 満了の日が過ぎているかで使用を止めず、検査や保険が有効かを判定しない。
- 運転日誌の各版には、運転開始日の会社暦で効く車両の版を `vehicle_revision` に残す。運転後の保険更新や使用停止で過去の版は変わらない。最初の有効日より前なら `null`、旧日誌では項目なし。車両IDと `history=true` で当時の版を照合する。
- 他のcontextへは `interface/queries/is-vehicle-registered` で、車両が台帳にあるかの真偽だけを渡す。
- 保存、閲覧、削除のログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。

## 検証

entityは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、冪等な再送、版の競合、登録番号の重なり、運転の記録が指す車両の削除、triggerは `infrastructure/repositories/vehicle.repository.d1.test.ts` でローカルD1に対して確かめる。

## 対象外

- 自動車検査、保険、リースの契約の手続きと費用。固定資産としての償却は `accounting/fixed-asset` が持つ。
- 安全運転管理者の選任が要る台数を数えること。
