# 評価 context

目標、評価期間、自己評価、評価者の評価と版を所有する。承認の正本はSystem、在籍と会社上の判断資格はCompanyに置く。依存方向は評価 → Company → Systemとする。

提出は内容の変更不能な版とSystem案件を同じtransactionで作る。判断はCompanyで現在の資格を再検査し、Systemの判断と評価の状態・履歴を同じtransactionで保存する。どちらの文も、Companyの `PrepareProcedureStart` と `PrepareProcedureDecision` で作る。管理権限を評価者の資格の代用にしない。

画面は追加しない。HTTP APIとMCPを提供する。変更には期待版、冪等キー、理由を要求し、確定後は変更しない。評価値は運用上の記録であり、給与・処遇の計算や自動決定を行わない。

## 操作する人

操作する人の本人確認、操作の権限、在籍は、入口が確かめる。評価は、その人と持っている権限を `ReviewSession` で、同じ条件を確かめる文と要求のIDを `c.var.revisions.access` で受け取り、文を読み書きと同じバッチに並べる。入口が確かめた後に資格を失った人には、内容を返さず、変更も残さない。シートを読めるかと判断できるかは、`ReviewAccessAdapter` とCompanyで決める。

## 判断待ちの一覧

`ReviewInboxAdapter` は、判断待ちの案件を、評価期間と、今その人が判断できるかで絞ってからページを切る。自分の判断が済んだ案件を先に外し、残りの判断の資格を一件ずつ確かめるので、後ろのページほど遅くなる。確かめるのは却下できるかどうかなので、次の段階が決まらずに承認できないシートと、本人が退職したシートも載る。

## 再送

同じ冪等キーの再送は前の結果（シートの中身）を返すので、返す前に呼んだ人が今もそのシートを読めるかを `ReviewAccessAdapter.revealReplay` で確かめ、読めなければ `404 sheet_not_found` で答える。前に送ったときに読めても、閲覧の権限、在籍、判断の資格、委任を失った後の再送には中身を渡さない。差し戻した評価者の再送も、本人が目標を直し始めた後は、下書きを読めないので同じく404になる。シートの作成、目標と自己評価の保存、提出、判断、取消のどの再送も同じで、保存の途中で別の要求が先に書いた場合の再送も含む。確かめた文は前の結果を返すのと同じバッチで流す。試験は `application/change-review-sheet.test.ts`、`infrastructure/adapters/review-access.adapter.test.ts` と `apps/web/tests/talent/review-authorization.integration.d1.test.ts`。
