-- Per-host choices as JSON (terminal theme, start command and folder, keep-alive, encoding,
-- agent path); NULL when every one is the default.
ALTER TABLE hosts ADD COLUMN options_json TEXT;
