SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS g0
      CROSS JOIN "public"."project_roles" AS g1
    WHERE
      g0."document_id" IS NOT NULL
      AND g0."project_id" IS NOT NULL
      AND g0."document_id" = $2::text
      AND g1."actor_id" IS NOT NULL
      AND g1."project_id" IS NOT NULL
      AND g1."role" IS NOT NULL
      AND g1."actor_id" = $1::text
      AND g1."project_id" = g0."project_id"
      AND g1."role" = 'editor'::text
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
