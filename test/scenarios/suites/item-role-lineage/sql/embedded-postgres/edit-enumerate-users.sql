SELECT DISTINCT
  'identity:User' AS "t0_tag",
  "r14"."v0" AS "t0_value"
FROM
  "public"."item_lineage" AS "rel_is_within_1"
  JOIN (
    SELECT
      "rel_user_share_2"."user_id" AS "v0",
      "rel_user_share_2"."role" AS "v1",
      "rel_user_share_2"."item_id" AS "v2"
    FROM
      "public"."item_shares" AS "rel_user_share_2"
    WHERE
      "rel_user_share_2"."user_id" IS NOT NULL
      AND "rel_user_share_2"."item_id" IS NOT NULL
      AND "rel_user_share_2"."role" IN ('editor'::text)
    UNION ALL
    SELECT
      "rel_has_team_role_4"."user_id" AS "v0",
      "rel_shared_with_team_3"."role" AS "v1",
      "rel_shared_with_team_3"."item_id" AS "v2"
    FROM
      "public"."team_shares" AS "rel_shared_with_team_3"
      JOIN "public"."team_roles" AS "rel_has_team_role_4" ON "rel_has_team_role_4"."team_id" = "rel_shared_with_team_3"."team_id"
    WHERE
      "rel_shared_with_team_3"."item_id" IS NOT NULL
      AND "rel_has_team_role_4"."user_id" IS NOT NULL
      AND "rel_shared_with_team_3"."role" IN ('editor'::text)
      AND "rel_has_team_role_4"."role" IN ('member'::text, 'lead'::text)
    UNION ALL
    SELECT
      "rel_linked_profile_7"."user_id" AS "v0",
      "rel_shared_with_group_5"."role" AS "v1",
      "rel_shared_with_group_5"."item_id" AS "v2"
    FROM
      "public"."group_shares" AS "rel_shared_with_group_5"
      JOIN "public"."group_profiles" AS "rel_group_profile_6" ON "rel_group_profile_6"."group_id" = "rel_shared_with_group_5"."group_id"
      JOIN "public"."linked_profiles" AS "rel_linked_profile_7" ON "rel_linked_profile_7"."profile_id" = "rel_group_profile_6"."profile_id"
    WHERE
      "rel_shared_with_group_5"."item_id" IS NOT NULL
      AND "rel_linked_profile_7"."user_id" IS NOT NULL
      AND "rel_shared_with_group_5"."role" IN ('editor'::text)
    UNION ALL
    SELECT
      "rel_has_team_role_9"."user_id" AS "v0",
      'editor' AS "v1",
      "rel_team_root_folder_8"."item_id" AS "v2"
    FROM
      "public"."team_root_folders" AS "rel_team_root_folder_8"
      JOIN "public"."team_roles" AS "rel_has_team_role_9" ON "rel_has_team_role_9"."team_id" = "rel_team_root_folder_8"."team_id"
    WHERE
      "rel_team_root_folder_8"."item_id" IS NOT NULL
      AND "rel_has_team_role_9"."user_id" IS NOT NULL
      AND "rel_has_team_role_9"."role" IN ('lead'::text, 'owner'::text)
    UNION ALL
    SELECT
      "rel_personal_root_folder_10"."user_id" AS "v0",
      'editor' AS "v1",
      "rel_personal_root_folder_10"."item_id" AS "v2"
    FROM
      "public"."personal_root_folders" AS "rel_personal_root_folder_10"
    WHERE
      "rel_personal_root_folder_10"."item_id" IS NOT NULL
      AND "rel_personal_root_folder_10"."user_id" IS NOT NULL
    UNION ALL
    SELECT
      "rel_has_org_role_13"."user_id" AS "v0",
      'editor' AS "v1",
      "rel_module_root_folder_11"."item_id" AS "v2"
    FROM
      "public"."module_root_folders" AS "rel_module_root_folder_11"
      JOIN unnest($2::uuid[]) AS "a12" ("v0") ON "a12"."v0" = "rel_module_root_folder_11"."organization_id"
      JOIN "public"."organization_roles" AS "rel_has_org_role_13" ON "rel_has_org_role_13"."organization_id" = "rel_module_root_folder_11"."organization_id"
    WHERE
      "rel_module_root_folder_11"."item_id" IS NOT NULL
      AND "rel_module_root_folder_11"."module" = 'shared_templates'
      AND "rel_has_org_role_13"."user_id" IS NOT NULL
      AND "rel_has_org_role_13"."role" IN ('staff'::text, 'admin'::text)
  ) AS "r14" ON "r14"."v2" = "rel_is_within_1"."ancestor_id"
  JOIN "public"."active_users" AS "rel_is_active_15" ON "rel_is_active_15"."user_id" = "r14"."v0"
  CROSS JOIN "public"."items" AS "rel_belongs_to_16"
  JOIN unnest($2::uuid[]) AS "a17" ("v0") ON "a17"."v0" = "rel_belongs_to_16"."organization_id"
WHERE
  "rel_is_within_1"."descendant_id" = $1::uuid
  AND "r14"."v1" IN ('editor'::text)
  AND "rel_belongs_to_16"."id" = $1::uuid
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "public"."suspended_users" AS "rel_is_suspended_18"
      WHERE
        "rel_is_suspended_18"."user_id" = "r14"."v0"
    )
  )
-- Parameters: ["00000000-0000-0000-0000-000000000004","{\"00000000-0000-0000-0000-000000000098\"}"]
