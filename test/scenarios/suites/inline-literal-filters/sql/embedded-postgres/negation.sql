SELECT
  'identity:Document' AS "t0_tag",
  "r4"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_role_1"."actor_id" AS "v0",
      "rel_role_1"."role" AS "v1",
      "rel_role_1"."project_id" AS "v2"
    FROM
      "public"."project_roles" AS "rel_role_1"
    WHERE
      "rel_role_1"."actor_id" IS NOT NULL
      AND "rel_role_1"."role" IS NOT NULL
      AND "rel_role_1"."project_id" IS NOT NULL
  ) AS "r2"
  JOIN (
    SELECT DISTINCT
      "rel_belongs_to_3"."document_id" AS "v0",
      "rel_belongs_to_3"."project_id" AS "v1"
    FROM
      "public"."project_documents" AS "rel_belongs_to_3"
    WHERE
      "rel_belongs_to_3"."document_id" IS NOT NULL
      AND "rel_belongs_to_3"."project_id" IS NOT NULL
  ) AS "r4" ON "r4"."v1" = "r2"."v2"
WHERE
  "r2"."v1" = 'admin'
  AND "r2"."v0" = $1::text
UNION ALL
SELECT
  'identity:Document' AS "t0_tag",
  "r8"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_role_5"."actor_id" AS "v0",
      "rel_role_5"."role" AS "v1",
      "rel_role_5"."project_id" AS "v2"
    FROM
      "public"."project_roles" AS "rel_role_5"
    WHERE
      "rel_role_5"."actor_id" IS NOT NULL
      AND "rel_role_5"."role" IS NOT NULL
      AND "rel_role_5"."project_id" IS NOT NULL
  ) AS "r6"
  JOIN (
    SELECT DISTINCT
      "rel_belongs_to_7"."document_id" AS "v0",
      "rel_belongs_to_7"."project_id" AS "v1"
    FROM
      "public"."project_documents" AS "rel_belongs_to_7"
    WHERE
      "rel_belongs_to_7"."document_id" IS NOT NULL
      AND "rel_belongs_to_7"."project_id" IS NOT NULL
  ) AS "r8" ON "r8"."v1" = "r6"."v2"
WHERE
  "r6"."v1" = 'editor'
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "public"."document_blocks" AS "rel_blocked_9"
      WHERE
        "rel_blocked_9"."document_id" = "r8"."v0"
    )
  )
  AND "r6"."v0" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
