SELECT
  1
FROM
  "fact_value_1" AS "s1"
WHERE
  "s1"."t1_type_code" = 2
  AND "s1"."t1_val" = ?1
-- Parameters: [1]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"boolean"},"encodedComponent":"val"}]
