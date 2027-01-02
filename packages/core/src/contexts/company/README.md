# Company

会社の記録と従業員の管理を所有する。法人、人、従業員、雇用、組織、所属、役職、責任、会社上の判断資格、手続きの承認者の決め方、アカウントと従業員の対応、人事発令、休業日の暦を扱う。業務ごとの流れと、Systemのアカウントの実装は持たない。

層の役割と書き方は [Contexts](../../README.md) に従う。ここにはCompanyだけの決まりを書く。

## 所有者の間

- 各所有者が自分のドメインを持つ。識別子、値、規則を公開するときも、別の所有者のEntityや保存の実装を公開する形に含めない。
- 人、従業員、雇用、定義、会社の情報、アカウントとの対応、組織、役員等の任期の登録・更新・取消は `change` に置く。一つの会社版に複数の種類の記録が入り、全体の整合を確かめて保存するため、記録の種類ごとの所有者より後に置く。種類ごとの値、規則、照会は元の所有者に残す。
- 上長、責任者、役職、決裁規程のような会社上の資格を誰が持つかは、`organization` の公開の照会（`ReadOrganizationalAuthorityCandidates` と `ReadCompanyGovernanceAuthority`）が答える。手続きのどの段階でどの資格を求め、判断の時にどう確かめ直すかは `procedure` が持つ。`organization` は手続きを知らない。
- 会社の手続きで申請を出す文は `PrepareProcedureStart`、判断を足す文は `PrepareProcedureDecision` で作り、業務の文と並べて保存する。判断できる人、代理、外す人、次の段階の決め方を、業務や入口に書き写さない。
- 会社台帳の変更は `change` のドメインで検証し、`CompanyChangeRepository.save` にその集約だけを渡す。保存する関数を渡したり、整合の検査を省いたりする経路を作らない。
- 台帳の整合（参照先の期間、任期や主務の重なり、上下の輪、変えられない持ち主）は、`CompanyResourceJournal.prepare` の中で `CompanyChangeConsistencyValue` だけが確かめる。触れた記録とその周りだけを読み、新しくできた食い違いだけを断る。台帳に載らないチームと同じ識別子の部署だけは、`CompanyChangeConsistencyAdapter` が今日の部署の表を読んで断る。記録の種別を足すときは、求めるもの、与えるもの、占めるもの、取り消しを止めるものを `CompanyResourceClaimsValue` に書く。データベースのtriggerに規則を書き足さない。判断は `.docs/decisions/026-check-company-changes-around-the-touched-records.md` に書く。

## 書き込みと参照

- 組織への参照の資格と能力は保存の前に確かめ、分からなければ断る。
- 人、従業員、雇用を変える資格は `CompanyActorValue.canChangeWorkforce` で確かめ、変更のEntityに条件を書き写さない。登録と取消には会社の変更の資格（company:write）と人事発令の確定の権限（employee:write）の両方が要り、更新は従業員の編集の資格（company:workforce:update）だけでもできる。取り消した記録を有効に戻す更新には、登録と同じ資格を求める。
- `employee:write` のような `company/workforce/permissions.ts` の名前は、Companyの中だけで使う。Systemに権限を求めるときは `employee:lifecycle:apply` のような権限の一覧にある名前を使う。一覧に無い名前を求めると、管理者のほかは誰も通らない。`scripts/web/check-code-structure.ts` が検査する。
- `CompanyActorValue` の資格と権限は一つずつ確かめる。会社を初期化する資格（company:admin）を、ほかの資格の代わりにしない。
- 保存は、書く主体（`c.var.revisions.access`）の `guards` を先頭に、`audit` の文を後ろに並べて、一つのバッチで行う。主体の種類や、`guards` が断った理由の名前を、業務で見分けない。ほかの業務の文（承認の案件など）を足すときは、`audit` の文と並べる。
- 直接の発令は、`PrepareDirectPersonnelAction` で確かめ、`ApplyDirectPersonnelAction` で確定する。確かめる方は書き込まない。
- 発令は、`EmployeeLedgerAdapter` が読んだ一人の台帳の版を `EmployeeHistoryEntity` に入れ、`ProjectPersonnelActionService` が次の履歴に置き換える。発令の種類を足すときは、どの記録のどの期間を書き換えるかだけを書く。足す版は `LedgerRecordValue` が前後の期間の違いから求めるので、版を直接組み立てない。参照先、重なり、輪をここで確かめない。判断は `.docs/decisions/029-compute-personnel-actions-from-the-ledger.md` に書く。
- 発令、部署の変更、会社の初期化は、一つの会社の変更にまとめて `CompanyResourceJournal.prepare` に渡す。所属、上長、責任、部署を変える変更は、組織の版をバッチごとに一つ進める。
- 書き込みには冪等キーと、読んだ時点の組織の版が要る。記録の版と会社の版が1ずつ進むこと、履歴を書き換えないことはD1でも確かめる。整合を確かめてから保存するまでの間の、ほかの保存は、会社の版が進んでいることで止まる。
- 保存済みの版は `ResourceRevisionValue.restore` で読み、これから書く版は `create` で作る。取り込んだ古い記録が決まりの外の雇用形態を持っていても、一覧の全体を失敗させない。書くときは決まりの値を求める。
- ある日の状態は、変わらない版から読む。履歴を書き換えない。
- 会社の今日の状態は、台帳から作り直せる写しの表（従業員、部署、所属、上長、外部のアカウント）に置く。書くのは `CompanyTodayAdapter` だけで、`CompanyResourceJournal.prepare` の文と、日付が変わった後の `RefreshCompanyToday` が使う。表へ直接書かない。例外は `company_units` のチームの行と、部署の非公開の印で、台帳に無いので `UnitRepository` が `PrepareUnitRow` で書く。
- 部署とチームを合わせた集まりは `ReadUnits`、ある人が読めない集まりと記録を置ける集まりは `ReadUnitAccess` で読む。誰が読めるかの規則は `UnitDaySql` に一度だけ書く。記録を集まりに置く業務は、入口で `ReadUnitAccess` を読んで答えを渡す。判断は `.docs/decisions/028-keep-teams-beside-departments.md` に書く。
- 一日の所属、上長、責任をまとめて判断に使うときは `ReadWorkforceDay` で読む。
- 名簿、部署、所属、上長、部下は `ReadCompanyDay` で読む。日を渡せば過去の状態も同じ照会で読める。ほかのSQLに組み込むときは `CompanyDaySql` の CTE を使う。一日の状態を台帳から作る規則は `CompanyLedgerDaySql` に一度だけ書く。判断は `.docs/decisions/027-keep-todays-company-state-as-a-copy-of-the-ledger.md` に書く。
- 記録の有効な期間は、全ての版と訂正から `CompanyResourceEffectivePeriodsValue` が組み立てる。訂正された版と、訂正のための取消を外す。SQLで期間を読むときは同じ規則の view `company_resource_effective_periods` を使い、`scripts/web/company-effective-periods-migration.test.ts` が二つの一致を確かめる。版を並べて期間を作る処理をほかに書かない。
- 休業日の暦（`calendar`）は会社の台帳に入れず、業務の記録と同じ版の表に、監査を残さずに持つ。直しても会社の版は進まない。期間の営業日は `ReadBusinessDays` で読む。暦の無い年は断られるので、利用する側で曜日から補わない。

- 退職後の回収確認は `personnel` の `employee_recovery_revisions` に従業員単位で追記する。雇用そのものは変更せず、終了した雇用の版・終了境界を明記する。自動点検は各台帳の回答を入口で組み合わせる。
