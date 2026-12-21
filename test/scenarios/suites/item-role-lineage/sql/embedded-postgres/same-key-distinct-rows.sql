SELECT
  EXISTS (
    SELECT
      1
    FROM
      (
        SELECT
          "item_id"
        FROM
          "public"."item_shares" AS s
        WHERE
          s."role" = 'viewer'::text
      ) AS g0
      CROSS JOIN (
        SELECT
          "item_id"
        FROM
          "public"."item_shares" AS s
        WHERE
          s."role" = 'editor'::text
      ) AS g1
    WHERE
      g0."item_id" IS NOT NULL
      AND g0."item_id" = $1::uuid
      AND g1."item_id" IS NOT NULL
      AND g1."item_id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000006"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
