SELECT DISTINCT
  E'identity:ServiceAccount'::text AS t0_tag,
  s."service_id"::text AS t0_value
FROM
  "public"."service_grants" AS s
WHERE
  s."service_id" IS NOT NULL
  AND s."document_id" IS NOT NULL
  AND s."document_id" = $1::text
UNION
SELECT DISTINCT
  E'identity:User'::text AS t0_tag,
  s."user_id"::text AS t0_value
FROM
  "public"."user_grants" AS s
WHERE
  s."user_id" IS NOT NULL
  AND s."document_id" IS NOT NULL
  AND s."document_id" = $1::text
-- Parameters: ["draft"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
