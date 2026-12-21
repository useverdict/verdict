SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1
    FROM
      "fact_value_1" AS "fact"
    WHERE
      "fact"."t1_type_code" IS 3
      AND "fact"."t1_val" IS CAST(?1 AS INTEGER)
  )
-- Parameters: ["-9223372036854775808"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
