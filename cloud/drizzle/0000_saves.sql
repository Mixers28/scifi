CREATE TABLE saves (
  owner TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('campaign','workshop')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  saved_at INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (owner, slot)
);
