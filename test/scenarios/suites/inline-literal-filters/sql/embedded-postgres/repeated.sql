SELECT
  E'identity:Document'::text AS t0_tag,
  g0."document_id" AS t0_value
FROM
  (
    SELECT DISTINCT
      "document_id",
      "project_id"
    FROM
      "public"."project_documents"
    WHERE
      "document_id" IS NOT NULL
      AND "project_id" IS NOT NULL
  ) AS g0
  CROSS JOIN (
    SELECT
      arm."actor_id" AS c0,
      arm."project_id" AS c1
    FROM
      (
        SELECT DISTINCT
          "actor_id",
          "role",
          "project_id"
        FROM
          "public"."project_roles"
        WHERE
          "actor_id" IS NOT NULL
          AND "role" IS NOT NULL
          AND "project_id" IS NOT NULL
      ) AS arm
    WHERE
      arm."role" = 'admin'::text
    UNION ALL
    SELECT
      arm."actor_id" AS c0,
      arm."project_id" AS c1
    FROM
      (
        SELECT DISTINCT
          "actor_id",
          "role",
          "project_id"
        FROM
          "public"."project_roles"
        WHERE
          "actor_id" IS NOT NULL
          AND "role" IS NOT NULL
          AND "project_id" IS NOT NULL
      ) AS arm
    WHERE
      arm."role" = 'admin'::text
    UNION ALL
    SELECT
      arm."actor_id" AS c0,
      arm."project_id" AS c1
    FROM
      (
        SELECT DISTINCT
          "actor_id",
          "role",
          "project_id"
        FROM
          "public"."project_roles"
        WHERE
          "actor_id" IS NOT NULL
          AND "role" IS NOT NULL
          AND "project_id" IS NOT NULL
      ) AS arm
    WHERE
      arm."role" = 'editor'::text
  ) AS g1
WHERE
  g1.c0 = $1::text
  AND g1.c1 = g0."project_id"
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
