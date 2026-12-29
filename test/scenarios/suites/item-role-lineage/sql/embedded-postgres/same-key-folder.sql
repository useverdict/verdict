SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."items" AS "s1"
    WHERE
      "s1"."kind" = 'folder'
      AND "s1"."id" IS NOT NULL
      AND EXISTS (
        SELECT
          1
        FROM
          "public"."items" AS "s2"
        WHERE
          "s2"."id" IS NOT NULL
          AND "s2"."id" = "s1"."id"
      )
      AND "s1"."id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
