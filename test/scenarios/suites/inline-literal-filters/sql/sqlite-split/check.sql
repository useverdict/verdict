SELECT
  1
FROM
  "fact_role_3" AS "s1"
  CROSS JOIN "fact_belongs_to_2" AS "s2"
WHERE
  "s2"."t2_type_code" = "s1"."t3_type_code"
  AND "s2"."t2_val" = "s1"."t3_val"
  AND "s1"."t2_type_code" = 1
  AND "s1"."t2_val" IN ('admin', 'editor')
  AND "s1"."t1_type_code" = 18
  AND "s2"."t1_type_code" = 16
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
  AND "s2"."t1_type_code" = 16
  AND "s2"."t1_val" = ?2
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
