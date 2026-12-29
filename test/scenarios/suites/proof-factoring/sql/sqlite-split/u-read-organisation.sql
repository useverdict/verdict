SELECT
  1
FROM
  "fact_has_role_3" AS "s1"
WHERE
  "s1"."t2_type_code" = 1
  AND "s1"."t2_val" = 'member'
  AND "s1"."t1_type_code" = 18
  AND "s1"."t3_type_code" = 17
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s1"."t3_type_code" = 17
  AND "s1"."t3_val" = ?2
-- Parameters: ["u","o"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Organisation"},"encodedComponent":"val"}]
