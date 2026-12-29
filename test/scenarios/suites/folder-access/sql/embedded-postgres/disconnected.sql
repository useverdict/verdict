SELECT
  EXISTS (
    WITH RECURSIVE
      "verdict_walk_0" ("node") AS (
        SELECT
          $1::text COLLATE "C" AS "node"
        WHERE
          $1::text IS NOT NULL
        UNION
        SELECT
          "hop3"."node"
        FROM
          "verdict_walk_0" AS "w1"
          CROSS JOIN LATERAL (
            SELECT
              "s2"."parent" AS "node"
            FROM
              "public"."parents" AS "s2"
            WHERE
              "s2"."child" IS NOT NULL
              AND "s2"."parent" IS NOT NULL
              AND "s2"."child" = "w1"."node"
            OFFSET
              0
          ) AS "hop3"
      )
    SELECT
      1
    FROM
      (
        SELECT
          "seed6"."t0_value",
          "seed6"."t1_value"
        FROM
          "verdict_walk_0" AS "w5"
          CROSS JOIN LATERAL (
            SELECT
              "s4"."actor" COLLATE "C" AS "t0_value",
              $1::text COLLATE "C" AS "t1_value"
            FROM
              "public"."grants" AS "s4"
            WHERE
              "s4"."actor" IS NOT NULL
              AND "s4"."folder" IS NOT NULL
              AND "s4"."folder" = "w5"."node"
            OFFSET
              0
          ) AS "seed6"
      ) AS "r7"
    WHERE
      "r7"."t0_value" = $2::text
      AND "r7"."t1_value" = $1::text
  ) AS result
-- Parameters: ["orphan","alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
