SELECT
  1
FROM
  "fact_member_2" AS "s1"
WHERE
  "s1"."t1_type_code" = 3
  AND "s1"."t1_val" = CAST(?1 AS INTEGER)
  AND 2 = 2
  AND "s1"."t2_type_code" = 3
  AND "s1"."t2_val" = CAST(?2 AS INTEGER)
-- Parameters: [7,8]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
