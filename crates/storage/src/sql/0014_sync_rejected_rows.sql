-- Rows a remote refused to store when they were pushed, which keep their project from counting as backed up there.
-- An entry goes once the remote answers the row in another way. The table is server-local and does not sync.
CREATE TABLE sync_rejected_rows (
    remote_id TEXT NOT NULL REFERENCES sync_remotes(id) ON DELETE CASCADE,
    table_name TEXT NOT NULL,
    row_key TEXT NOT NULL,
    PRIMARY KEY (remote_id, table_name, row_key)
) WITHOUT ROWID;
