SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS g0
      CROSS JOIN (
        SELECT
          arm."actor_id" AS c0,
          arm."project_id" AS c1
        FROM
          "public"."project_roles" AS arm
        WHERE
          arm."actor_id" IS NOT NULL
          AND arm."project_id" IS NOT NULL
          AND arm."role" IS NOT NULL
          AND arm."role" = 'viewer'::text
        UNION ALL
        SELECT
          arm."actor_id" AS c0,
          arm."project_id" AS c1
        FROM
          "public"."project_roles" AS arm
        WHERE
          arm."actor_id" IS NOT NULL
          AND arm."project_id" IS NOT NULL
          AND arm."role" IS NOT NULL
          AND arm."role" = 'editor'::text
      ) AS g1
    WHERE
      g0."document_id" IS NOT NULL
      AND g0."project_id" IS NOT NULL
      AND g0."document_id" = $2::text
      AND g1.c0 = $1::text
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
          AND g2."document_id" = $2::text
      )
  ) AS result
-- Parameters: ["alice","overview"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
