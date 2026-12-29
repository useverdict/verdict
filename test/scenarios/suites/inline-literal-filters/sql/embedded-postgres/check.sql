SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_roles" AS "s1"
      CROSS JOIN "public"."project_documents" AS "s2"
    WHERE
      "s1"."actor_id" IS NOT NULL
      AND "s1"."role" IS NOT NULL
      AND "s1"."project_id" IS NOT NULL
      AND "s2"."document_id" IS NOT NULL
      AND "s2"."project_id" IS NOT NULL
      AND "s2"."project_id" = "s1"."project_id"
      AND "s1"."role" IN ('admin'::text, 'editor'::text)
      AND "s1"."actor_id" = $1::text
      AND "s2"."document_id" = $2::text
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
