-- Read-only probe for the Setting.value scalar JSONB decode bug.
-- Pre-fix observation: logs/setting-read-check.out and artifacts/config-seed-live.out both show
--   "Failed to decode column Setting.value with codec 'pg/jsonb@1': Unexpected token 's', \"sandbox\" is not valid JSON"
-- for config:PAYPAL_ENV, whose JSON value is the scalar string "sandbox".
SELECT key, value::text AS value_json_text FROM "Setting" WHERE key = 'config:PAYPAL_ENV';
-- Expected scalar JSON text: "sandbox" (quotes included). This SQL was NOT re-executed after
-- the fix during this capture; post-fix functional proof is the successful production config
-- seed (bundle 2026-11-29-D1-config-seed-production), which calls listSettingRows()/writeSettingRow().
-- Fix location: backend/src/shared/services/settingRows.ts (cast `value` to text, JSON.parse in app code).
-- Rollback: not applicable — this bundle records a read-only diagnostic; no rows were changed.
