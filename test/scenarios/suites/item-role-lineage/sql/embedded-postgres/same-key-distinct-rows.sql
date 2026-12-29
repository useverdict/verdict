SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."item_shares" AS "s1"
    WHERE
      "s1"."role" = 'viewer'
      AND "s1"."item_id" IS NOT NULL
      AND EXISTS (
        SELECT
          1
        FROM
          "public"."item_shares" AS "s2"
        WHERE
          "s2"."role" = 'editor'
          AND "s2"."item_id" IS NOT NULL
          AND "s2"."item_id" = "s1"."item_id"
      )
      AND "s1"."item_id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000006"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
