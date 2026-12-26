#!/bin/sh
set -eu

PATH=/usr/sbin:/usr/bin:/sbin:/bin
DB="${ITEMIZED_DB:-/srv/itemized/itemized.db}"

JSON="$(sqlite3 -json "$DB" <<'SQL'
WITH RECURSIVE
  tree(id, name, parent_id, is_freezer, path) AS (
    SELECT id, name, parent_id, is_freezer, name
    FROM locations
    WHERE parent_id IS NULL
    UNION ALL
    SELECT l.id, l.name, l.parent_id, l.is_freezer,
           tree.path || ' > ' || l.name
    FROM locations l
    JOIN tree ON l.parent_id = tree.id
  )
SELECT id, name, is_freezer, path
FROM tree
ORDER BY path COLLATE NOCASE, id;
SQL
)"

[ -n "$JSON" ] || JSON='[]'
printf '%s\n' "$JSON" | jq -c .
