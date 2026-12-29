SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."service_grants" AS "s1"
    WHERE
      "s1"."service_id" IS NOT NULL
      AND "s1"."document_id" IS NOT NULL
      AND "s1"."service_id" = $1::text
      AND "s1"."document_id" = $2::text
  ) AS result
-- Parameters: ["reviewer","status"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"ServiceAccount"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
