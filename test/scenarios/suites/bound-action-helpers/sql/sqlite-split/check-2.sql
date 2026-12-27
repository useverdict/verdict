SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0"
    WHERE
      2 IS CAST(?1 AS INTEGER)
      AND "fact_0"."t1_type_code" IS 3
      AND "fact_0"."t1_val" IS CAST(?2 AS INTEGER)
      AND "fact_0"."t2_type_code" IS 3
      AND "fact_0"."t2_val" IS CAST(?3 AS INTEGER)
  )
-- Parameters: [2,7,8]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
