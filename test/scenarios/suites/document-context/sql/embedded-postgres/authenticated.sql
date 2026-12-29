SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."document_owners" AS "s1"
    WHERE
      "s1"."document_id" IS NOT NULL
      AND "s1"."owner_id" IS NOT NULL
      AND EXISTS (
        SELECT
          1
        FROM
          unnest($1::text[]) AS "a2" ("v0")
        WHERE
          "a2"."v0" = "s1"."owner_id"
      )
      AND "s1"."owner_id" = $2::text
      AND "s1"."document_id" = $3::text
  ) AS result
-- Parameters: ["{\"alice\"}","alice","draft"]
-- Parameter origins: [{"kind":"context-array","predicate":"authenticated","tags":[null],"argumentPosition":0,"arrayComponent":"value"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
