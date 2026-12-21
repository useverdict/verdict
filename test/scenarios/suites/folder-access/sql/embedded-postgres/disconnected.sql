WITH RECURSIVE
  verdict_walk (node) AS (
    SELECT
      $2::text COLLATE "C"
    UNION
    SELECT
      s."parent" COLLATE "C"
    FROM
      verdict_walk AS path
      JOIN "public"."parents" AS s ON s."child" COLLATE "C" = path.node
    WHERE
      s."parent" IS NOT NULL
  )
SELECT
  EXISTS (
    SELECT
      1
    FROM
      verdict_walk AS path
    WHERE
      EXISTS (
        SELECT
          1
        FROM
          "public"."grants" AS s
        WHERE
          s."actor" COLLATE "C" = $1::text
          AND s."folder" COLLATE "C" = path.node
      )
  ) AS result
-- Parameters: ["alice","orphan"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
