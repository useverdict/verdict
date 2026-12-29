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
      AND "s2"."role" IS NOT NULL
      AND "s2"."project_id" IS NOT NULL
      AND "s2"."role" COLLATE "C" IN ('admin'::text, 'editor''s'::text)
      AND "s2"."project_id" COLLATE "C" = "s1"."project_id"
      AND "s2"."actor_id" COLLATE "C" = $1::text
      AND "s1"."document_id" COLLATE "C" = $2::text
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
