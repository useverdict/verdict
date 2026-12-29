SELECT
  1
FROM
  "fact_value_1" AS "s1"
WHERE
  "s1"."t1_type_code" = 1
  AND "s1"."t1_val" = ?1
-- Parameters: ["1"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
