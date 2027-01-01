SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."items" AS "rel_is_folder_1"
      CROSS JOIN "public"."items" AS "rel_item_record_2"
    WHERE
      "rel_is_folder_1"."kind" = 'folder'
      AND "rel_is_folder_1"."id" = $1::uuid
      AND "rel_item_record_2"."id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
