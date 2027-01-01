SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."document_owners" AS "rel_owner_1"
      CROSS JOIN unnest($3::text[]) AS "a2" ("v0")
    WHERE
      "rel_owner_1"."document_id" = $2::text
      AND "rel_owner_1"."owner_id" = $1::text
      AND "a2"."v0" = $1::text
  ) AS result
-- Parameters: ["alice","draft","{\"alice\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"},{"kind":"context-array","predicate":"authenticated","tags":[null],"argumentPosition":0,"arrayComponent":"value"}]
