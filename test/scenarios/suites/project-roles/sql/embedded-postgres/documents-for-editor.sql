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
          "project_id",
          "role"
        FROM
          "public"."project_roles"
        WHERE
          "actor_id" IS NOT NULL
          AND "project_id" IS NOT NULL
          AND "role" IS NOT NULL
      ) AS arm
    WHERE
      arm."role" = 'viewer'::text
    UNION ALL
    SELECT
      arm."actor_id" AS c0,
      arm."project_id" AS c1
    FROM
      (
        SELECT DISTINCT
          "actor_id",
          "project_id",
          "role"
        FROM
          "public"."project_roles"
        WHERE
          "actor_id" IS NOT NULL
          AND "project_id" IS NOT NULL
          AND "role" IS NOT NULL
      ) AS arm
    WHERE
      arm."role" = 'editor'::text
  ) AS g1
WHERE
  g1.c0 = $1::text
  AND g1.c1 = g0."project_id"
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "public"."document_blocks" AS g2
    WHERE
      g2."actor_id" IS NOT NULL
      AND g2."document_id" IS NOT NULL
      AND g2."actor_id" = $1::text
      AND g2."document_id" = g0."document_id"
  )
-- Parameters: ["bob"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
