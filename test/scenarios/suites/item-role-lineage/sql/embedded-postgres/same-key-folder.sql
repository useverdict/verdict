SELECT
  EXISTS (
    SELECT
      1
    FROM
      (
        SELECT
          "id"
        FROM
          "public"."items" AS s
        WHERE
          s."kind" = 'folder'::text
      ) AS g0
      CROSS JOIN "public"."items" AS g1
    WHERE
      g0."id" IS NOT NULL
      AND g0."id" = $1::uuid
      AND g1."id" IS NOT NULL
      AND g1."id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
