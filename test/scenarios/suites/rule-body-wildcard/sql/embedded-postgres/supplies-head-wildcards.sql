SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."secrets" AS "s1"
    WHERE
      "s1"."id" IS NOT NULL
      AND "s1"."env_id" IS NOT NULL
      AND "s1"."archived" IS NOT NULL
      AND "s1"."archived" = FALSE
      AND "s1"."id" = $3::text
      AND $1::text = $1::text
      AND $2::text = $2::text
  ) AS result
-- Parameters: ["edit","other","assigned"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Environment"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Secret"},"encodedComponent":"text"}]
