SELECT
  'identity:Document' AS "t0_tag",
  "r2"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_belongs_to_1"."document_id" AS "v0",
      "rel_belongs_to_1"."project_id" AS "v1"
    FROM
      "public"."project_documents" AS "rel_belongs_to_1"
    WHERE
      "rel_belongs_to_1"."document_id" IS NOT NULL
      AND "rel_belongs_to_1"."project_id" IS NOT NULL
  ) AS "r2"
  JOIN (
    SELECT
      "r4"."v0" AS "v0",
      "r4"."v2" AS "v1"
    FROM
      (
        SELECT DISTINCT
          "rel_role_3"."actor_id" AS "v0",
          "rel_role_3"."role" AS "v1",
          "rel_role_3"."project_id" AS "v2"
        FROM
          "public"."project_roles" AS "rel_role_3"
        WHERE
          "rel_role_3"."actor_id" IS NOT NULL
          AND "rel_role_3"."role" IS NOT NULL
          AND "rel_role_3"."project_id" IS NOT NULL
      ) AS "r4"
    WHERE
      "r4"."v1" = 'admin'
    UNION ALL
    SELECT
      "r6"."v0" AS "v0",
      "r6"."v2" AS "v1"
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
    WHERE
      "r6"."v1" = 'admin'
    UNION ALL
    SELECT
      "r8"."v0" AS "v0",
      "r8"."v2" AS "v1"
    FROM
      (
        SELECT DISTINCT
          "rel_role_7"."actor_id" AS "v0",
          "rel_role_7"."role" AS "v1",
          "rel_role_7"."project_id" AS "v2"
        FROM
          "public"."project_roles" AS "rel_role_7"
        WHERE
          "rel_role_7"."actor_id" IS NOT NULL
          AND "rel_role_7"."role" IS NOT NULL
          AND "rel_role_7"."project_id" IS NOT NULL
      ) AS "r8"
    WHERE
      "r8"."v1" = 'editor'
  ) AS "r9" ON "r9"."v1" = "r2"."v1"
WHERE
  "r9"."v0" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
