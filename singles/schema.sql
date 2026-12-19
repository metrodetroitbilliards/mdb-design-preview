PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS score_matches (
 id TEXT PRIMARY KEY, event_id TEXT NOT NULL, match_label TEXT NOT NULL,
 seat0 TEXT NOT NULL, seat1 TEXT NOT NULL, create_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(json_valid(state)), version INTEGER NOT NULL DEFAULT 0,
 created TEXT NOT NULL, UNIQUE(event_id,match_label)
);
CREATE TABLE IF NOT EXISTS score_commands (
 match_id TEXT NOT NULL REFERENCES score_matches(id), id TEXT NOT NULL,
 expected INTEGER NOT NULL, payload_hash TEXT NOT NULL,
 next_state TEXT NOT NULL CHECK(json_valid(next_state)), created TEXT NOT NULL,
 PRIMARY KEY(match_id,id)
);
CREATE TRIGGER IF NOT EXISTS score_command_guard BEFORE INSERT ON score_commands BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM score_matches WHERE id=NEW.match_id AND version=NEW.expected)
 THEN RAISE(ABORT,'stale_score_revision') END;
 SELECT CASE WHEN json_extract(NEW.next_state,'$.version')!=NEW.expected+1
 THEN RAISE(ABORT,'invalid_score_revision') END;
END;
CREATE TRIGGER IF NOT EXISTS score_command_commit AFTER INSERT ON score_commands BEGIN
 UPDATE score_matches SET state=NEW.next_state,version=NEW.expected+1 WHERE id=NEW.match_id;
END;
CREATE TABLE IF NOT EXISTS score_rates (key TEXT PRIMARY KEY,count INTEGER NOT NULL);

-- Phase 3D additive local schema. No production application is authorized.
-- Plaintext join codes and claimed credentials are never stored here.
CREATE TABLE IF NOT EXISTS score_join_codes (
 match_id TEXT NOT NULL REFERENCES score_matches(id),
 seat INTEGER NOT NULL CHECK(seat IN (0,1)),
 code_hash TEXT NOT NULL UNIQUE CHECK(length(code_hash)=64),
 expires_at INTEGER NOT NULL,
 claimed_hash TEXT CHECK(claimed_hash IS NULL OR length(claimed_hash)=64),
 claimed_at INTEGER,
 PRIMARY KEY(match_id,seat), UNIQUE(match_id,claimed_hash),
 CHECK((claimed_hash IS NULL AND claimed_at IS NULL) OR
       (claimed_hash IS NOT NULL AND claimed_at IS NOT NULL))
);

