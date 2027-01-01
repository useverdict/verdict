"i"."id" IN (
  WITH
    "mapped_source_37" AS NOT MATERIALIZED (
      SELECT
        "source38"."user_id"
      FROM
        "public"."suspended_users" AS "source38"
    ),
    "mapped_source_35" AS NOT MATERIALIZED (
      SELECT
        "source36"."user_id"
      FROM
        "public"."active_users" AS "source36"
    ),
    "mapped_source_33" AS NOT MATERIALIZED (
      SELECT
        "source34"."id",
        "source34"."organization_id"
      FROM
        "public"."items" AS "source34"
    ),
    "mapped_source_31" AS NOT MATERIALIZED (
      SELECT
        "source32"."descendant_id",
        "source32"."ancestor_id"
      FROM
        "public"."item_lineage" AS "source32"
    )
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."module_root_folders" AS "rel_module_root_folder_11" ON "rel_module_root_folder_11"."item_id" = "rel_is_within_1"."ancestor_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_23" ON "rel_belongs_to_23"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_24"
  WHERE
    "rel_module_root_folder_11"."module" = 'shared_templates'
    AND "rel_module_root_folder_11"."organization_id" = ($1::uuid[]) [1]
    AND EXISTS (
      SELECT
        1
      FROM
        "public"."organization_roles" AS "rel_has_org_role_12"
      WHERE
        "rel_has_org_role_12"."user_id" = $2::uuid
        AND "rel_has_org_role_12"."organization_id" = ($1::uuid[]) [1]
        AND "rel_has_org_role_12"."role" IN ('staff'::text, 'admin'::text)
    )
    AND "rel_belongs_to_23"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_24"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_30"
        WHERE
          "rel_is_suspended_30"."user_id" = $2::uuid
      )
    )
  UNION ALL
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."item_shares" AS "rel_user_share_2" ON "rel_user_share_2"."item_id" = "rel_is_within_1"."ancestor_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_13" ON "rel_belongs_to_13"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_14"
  WHERE
    "rel_user_share_2"."user_id" = $2::uuid
    AND "rel_user_share_2"."role" IN ('editor'::text)
    AND "rel_belongs_to_13"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_14"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_25"
        WHERE
          "rel_is_suspended_25"."user_id" = $2::uuid
      )
    )
  UNION ALL
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."team_shares" AS "rel_shared_with_team_3" ON "rel_shared_with_team_3"."item_id" = "rel_is_within_1"."ancestor_id"
    JOIN "public"."team_roles" AS "rel_has_team_role_4" ON "rel_has_team_role_4"."team_id" = "rel_shared_with_team_3"."team_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_15" ON "rel_belongs_to_15"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_16"
  WHERE
    "rel_has_team_role_4"."user_id" = $2::uuid
    AND "rel_shared_with_team_3"."role" IN ('editor'::text)
    AND "rel_has_team_role_4"."role" IN ('member'::text, 'lead'::text)
    AND "rel_belongs_to_15"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_16"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_26"
        WHERE
          "rel_is_suspended_26"."user_id" = $2::uuid
      )
    )
  UNION ALL
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."group_shares" AS "rel_shared_with_group_5" ON "rel_shared_with_group_5"."item_id" = "rel_is_within_1"."ancestor_id"
    CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_6"
    JOIN "public"."group_profiles" AS "rel_group_profile_7" ON "rel_group_profile_7"."profile_id" = "rel_linked_profile_6"."profile_id"
    AND "rel_group_profile_7"."group_id" = "rel_shared_with_group_5"."group_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_17" ON "rel_belongs_to_17"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_18"
  WHERE
    "rel_linked_profile_6"."user_id" = $2::uuid
    AND "rel_shared_with_group_5"."role" IN ('editor'::text)
    AND "rel_belongs_to_17"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_18"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_27"
        WHERE
          "rel_is_suspended_27"."user_id" = $2::uuid
      )
    )
  UNION ALL
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."team_root_folders" AS "rel_team_root_folder_8" ON "rel_team_root_folder_8"."item_id" = "rel_is_within_1"."ancestor_id"
    JOIN "public"."team_roles" AS "rel_has_team_role_9" ON "rel_has_team_role_9"."team_id" = "rel_team_root_folder_8"."team_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_19" ON "rel_belongs_to_19"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_20"
  WHERE
    "rel_has_team_role_9"."user_id" = $2::uuid
    AND "rel_has_team_role_9"."role" IN ('lead'::text, 'owner'::text)
    AND "rel_belongs_to_19"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_20"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_28"
        WHERE
          "rel_is_suspended_28"."user_id" = $2::uuid
      )
    )
  UNION ALL
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "mapped_source_31" AS "rel_is_within_1"
    JOIN "public"."personal_root_folders" AS "rel_personal_root_folder_10" ON "rel_personal_root_folder_10"."item_id" = "rel_is_within_1"."ancestor_id"
    JOIN "mapped_source_33" AS "rel_belongs_to_21" ON "rel_belongs_to_21"."id" = "rel_is_within_1"."descendant_id"
    CROSS JOIN "mapped_source_35" AS "rel_is_active_22"
  WHERE
    "rel_personal_root_folder_10"."user_id" = $2::uuid
    AND "rel_belongs_to_21"."organization_id" = ($1::uuid[]) [1]
    AND "rel_is_active_22"."user_id" = $2::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "mapped_source_37" AS "rel_is_suspended_29"
        WHERE
          "rel_is_suspended_29"."user_id" = $2::uuid
      )
    )
)
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091"]
-- Parameter origins: [{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":[null],"argumentPosition":0,"arrayComponent":"value"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"}]
