SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS "s1"
      CROSS JOIN "public"."project_roles" AS "s2"
    WHERE
      "s1"."document_id" IS NOT NULL
      AND "s1"."project_id" IS NOT NULL
      AND "s2"."actor_id" IS NOT NULL
      AND "s2"."project_id" IS NOT NULL
      AND "s2"."role" IS NOT NULL
      AND "s2"."role" IN ('viewer'::text, 'editor'::text)
      AND "s2"."project_id" = "s1"."project_id"
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."document_blocks" AS "s3"
          WHERE
            "s3"."actor_id" IS NOT NULL
            AND "s3"."document_id" IS NOT NULL
            AND "s3"."actor_id" = "s2"."actor_id"
            AND "s3"."document_id" = "s1"."document_id"
        )
      )
      AND "s2"."actor_id" = $1::text
      AND 'read' = 'read'
      AND "s1"."document_id" = $2::text
  ) AS result
-- Parameters: ["alice","overview"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
