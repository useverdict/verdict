SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."secrets" AS "rel_secret_1"
    WHERE
      "rel_secret_1"."env_id" IS NOT NULL
      AND "rel_secret_1"."archived" = FALSE
      AND "rel_secret_1"."id" = $1::text
  ) AS result
-- Parameters: ["assigned"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Secret"},"encodedComponent":"text"}]
