-- 業務定義を別の定義へ置き換えられるようにする（判断 012）。置き換えでは実行履歴を移す先の定義へ付け替えるので、
-- 実行履歴の書き換えを、指す定義と版だけを変えるものに限って受け付ける。報告者、エージェント、実行の識別子、報告した
-- 内容（snapshot_json の slug と definition_revision を含む）、受け取った時刻は変えない。移す先は別の定義で、その定義の
-- 最新の版が利用中であることを確かめる。ほかの書き換えは今までどおり拒否する。
DROP TRIGGER routine_run_no_update;
--> statement-breakpoint
CREATE TRIGGER routine_run_no_update BEFORE UPDATE ON routine_runs
WHEN NEW.reporter_account_id IS NOT OLD.reporter_account_id
  OR NEW.agent_id IS NOT OLD.agent_id
  OR NEW.id IS NOT OLD.id
  OR NEW.snapshot_json IS NOT OLD.snapshot_json
  OR NEW.received_at IS NOT OLD.received_at
  OR NEW.definition_id IS OLD.definition_id
  OR NOT EXISTS (
    SELECT 1 FROM routine_definitions target
    WHERE target.id = NEW.definition_id AND target.revision = NEW.definition_revision
      AND target.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM routine_definitions later
        WHERE later.slug = target.slug AND later.revision > target.revision
      )
  )
BEGIN SELECT raise(ABORT, 'work_execution_run_immutable'); END;
