"i"."id" IN (
  SELECT
    "rel_is_within_1"."descendant_id" AS "value"
  FROM
    "public"."item_lineage" AS "rel_is_within_1"
    CROSS JOIN "public"."active_users" AS "rel_is_active_14"
    JOIN "public"."items" AS "rel_belongs_to_15" ON "rel_belongs_to_15"."id" = "rel_is_within_1"."descendant_id"
    JOIN unnest($2::uuid[]) AS "a16" ("v0") ON "a16"."v0" = "rel_belongs_to_15"."organization_id"
  WHERE
    "rel_is_within_1"."ancestor_id" IS NOT NULL
    AND (
      (
        EXISTS (
          SELECT
            1
          FROM
            "public"."item_shares" AS "rel_user_share_2"
          WHERE
            "rel_user_share_2"."user_id" = $1::uuid
            AND "rel_user_share_2"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_user_share_2"."role" IN ('editor'::text)
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."team_roles" AS "rel_has_team_role_3"
            CROSS JOIN "public"."team_shares" AS "rel_shared_with_team_4"
          WHERE
            "rel_has_team_role_3"."user_id" = $1::uuid
            AND "rel_shared_with_team_4"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_shared_with_team_4"."team_id" = "rel_has_team_role_3"."team_id"
            AND "rel_shared_with_team_4"."role" IN ('editor'::text)
            AND "rel_has_team_role_3"."role" IN ('member'::text, 'lead'::text)
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."group_shares" AS "rel_shared_with_group_5"
            CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_6"
            CROSS JOIN "public"."group_profiles" AS "rel_group_profile_7"
          WHERE
            "rel_shared_with_group_5"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_linked_profile_6"."user_id" = $1::uuid
            AND "rel_group_profile_7"."profile_id" = "rel_linked_profile_6"."profile_id"
            AND "rel_group_profile_7"."group_id" = "rel_shared_with_group_5"."group_id"
            AND "rel_shared_with_group_5"."role" IN ('editor'::text)
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."team_roles" AS "rel_has_team_role_8"
            CROSS JOIN "public"."team_root_folders" AS "rel_team_root_folder_9"
          WHERE
            "rel_has_team_role_8"."user_id" = $1::uuid
            AND "rel_team_root_folder_9"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_team_root_folder_9"."team_id" = "rel_has_team_role_8"."team_id"
            AND "rel_has_team_role_8"."role" IN ('lead'::text, 'owner'::text)
            AND 'editor' IN ('editor'::text)
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."personal_root_folders" AS "rel_personal_root_folder_10"
          WHERE
            "rel_personal_root_folder_10"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_personal_root_folder_10"."user_id" = $1::uuid
            AND 'editor' IN ('editor'::text)
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."module_root_folders" AS "rel_module_root_folder_11"
            CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_12"
            CROSS JOIN unnest($2::uuid[]) AS "a13" ("v0")
          WHERE
            "rel_module_root_folder_11"."item_id" = "rel_is_within_1"."ancestor_id"
            AND "rel_module_root_folder_11"."module" = 'shared_templates'
            AND "rel_has_org_role_12"."role" IN ('staff'::text, 'admin'::text)
            AND "rel_has_org_role_12"."user_id" = $1::uuid
            AND "rel_has_org_role_12"."organization_id" = "rel_module_root_folder_11"."organization_id"
            AND "a13"."v0" = "rel_module_root_folder_11"."organization_id"
            AND 'editor' IN ('editor'::text)
        )
      )
    )
    AND "rel_is_active_14"."user_id" = $1::uuid
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "public"."suspended_users" AS "rel_is_suspended_17"
        WHERE
          "rel_is_suspended_17"."user_id" = $1::uuid
      )
    )
)
-- Parameters: ["00000000-0000-0000-0000-000000000091","{\"00000000-0000-0000-0000-000000000098\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":[null],"argumentPosition":0,"arrayComponent":"value"}]
