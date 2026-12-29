SELECT
  1
FROM
  "fact_value_1" AS "s1"
WHERE
  "s1"."t1_type_code" = 3
  AND "s1"."t1_val" = CAST(?1 AS INTEGER)
-- Parameters: ["-9223372036854775808"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
