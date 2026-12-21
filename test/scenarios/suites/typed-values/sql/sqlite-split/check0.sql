SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1
    FROM
      "fact_value_1" AS "fact"
    WHERE
      "fact"."t1_type_code" IS 1
      AND "fact"."t1_val" IS ?1
  )
-- Parameters: ["1"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
