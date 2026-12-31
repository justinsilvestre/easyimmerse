-- When each project was last saved to a project file, and the change sequence up to which that file holds its changes.
-- The table is server-local and does not sync.
CREATE TABLE project_exports (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    exported_through_seq INTEGER NOT NULL,
    exported_at_ms INTEGER NOT NULL
);
