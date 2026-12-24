-- 役職の就任と合議体の構成員は、終了日を付けても状態が active のまま残る。状態だけで「席ごとに一つ」とする索引は、
-- 前任が終えた後の後任と再任を断っていた。任期の重なりは保存の前に、訂正を除いた全ての版の期間で確かめる。
-- 会社の版で書き込みは一つずつになるので、保存と同時に確かめる制約は足さない。
DROP INDEX company_active_office_holder_uniq;
--> statement-breakpoint
DROP INDEX company_active_collective_body_member_uniq;
