WITH
  pg_def_38 AS (
    SELECT
      fused_39.t0_tag AS t0_tag,
      fused_39.t0_value AS t0_value,
      fused_39.t1_tag AS t1_tag,
      fused_39.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."actor"::text COLLATE "C" AS t0_value,
          'identity:Folder'::text AS t1_tag,
          s."folder"::text COLLATE "C" AS t1_value
        FROM
          "public"."folder_admins" AS s
        WHERE
          s."actor" IS NOT NULL
          AND s."folder" IS NOT NULL
      ) AS fused_39
    WHERE
      fused_39.t0_tag = 'identity:User'
      AND fused_39.t1_tag = 'identity:Folder'
      AND fused_39.t0_tag = 'identity:User'::text
      AND fused_39.t0_value = $1::text
      AND fused_39.t1_tag = 'identity:Folder'::text
      AND fused_39.t1_value = $2::text
  ),
  pg_def_28 AS (
    SELECT
      p29.t0_tag AS t0_tag,
      p29.t0_value AS t0_value,
      p29.t1_tag AS t1_tag,
      p29.t1_value AS t1_value,
      p29.t2_tag AS t2_tag,
      p29.t2_value AS t2_value
    FROM
      (
        SELECT
          p30.t0_tag AS t0_tag,
          p30.t0_value AS t0_value,
          p30.t1_tag AS t1_tag,
          p30.t1_value AS t1_value,
          p30.t2_tag AS t2_tag,
          p30.t2_value AS t2_value
        FROM
          (
            SELECT
              p31.t0_tag AS t0_tag,
              p31.t0_value AS t0_value,
              p31.t1_tag AS t1_tag,
              p31.t1_value AS t1_value,
              p31.t2_tag AS t2_tag,
              p31.t2_value AS t2_value
            FROM
              (
                SELECT
                  p32.t0_tag AS t0_tag,
                  p32.t0_value AS t0_value,
                  p32.t1_tag AS t1_tag,
                  p32.t1_value AS t1_value,
                  p32.t2_tag AS t2_tag,
                  p32.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p33.t0_tag AS t0_tag,
                      p33.t0_value AS t0_value,
                      p33.t1_tag AS t1_tag,
                      p33.t1_value AS t1_value,
                      p33.t2_tag AS t2_tag,
                      p33.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p34.t0_tag AS t0_tag,
                          p34.t0_value AS t0_value,
                          p34.t1_tag AS t1_tag,
                          p34.t1_value AS t1_value,
                          p34.t2_tag AS t2_tag,
                          p34.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p35.t0_tag AS t0_tag,
                              p35.t0_value AS t0_value,
                              p35.t1_tag AS t1_tag,
                              p35.t1_value AS t1_value,
                              p35.t2_tag AS t2_tag,
                              p35.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  p36.t0_tag AS t0_tag,
                                  p36.t0_value AS t0_value,
                                  p36.t1_tag AS t1_tag,
                                  p36.t1_value AS t1_value,
                                  p36.t2_tag AS t2_tag,
                                  p36.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      fused_37.t0_tag AS t0_tag,
                                      fused_37.t0_value AS t0_value,
                                      'string'::text AS t1_tag,
                                      'admin'::text COLLATE "C" AS t1_value,
                                      fused_37.t1_tag AS t2_tag,
                                      fused_37.t1_value AS t2_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value
                                        FROM
                                          pg_def_38 AS d
                                      ) AS fused_37
                                    WHERE
                                      fused_37.t0_tag = 'identity:User'
                                      AND fused_37.t1_tag = 'identity:Folder'
                                  ) AS p36
                              ) AS p35
                            WHERE
                              p35.t0_tag = 'identity:User'
                          ) AS p34
                        WHERE
                          p34.t1_tag = 'string'
                      ) AS p33
                    WHERE
                      p33.t2_tag = 'identity:Folder'
                  ) AS p32
                WHERE
                  p32.t1_tag = 'string'::text
                  AND p32.t1_value = 'admin'::text
              ) AS p31
            WHERE
              p31.t0_tag = 'identity:User'::text
              AND p31.t0_value = $1::text
          ) AS p30
        WHERE
          p30.t1_tag = 'string'::text
          AND p30.t1_value = 'admin'::text
      ) AS p29
    WHERE
      p29.t2_tag = 'identity:Folder'::text
      AND p29.t2_value = $2::text
  ),
  pg_def_19 AS (
    SELECT
      p20.t0_tag AS t0_tag,
      p20.t0_value AS t0_value,
      p20.t1_tag AS t1_tag,
      p20.t1_value AS t1_value,
      p20.t2_tag AS t2_tag,
      p20.t2_value AS t2_value
    FROM
      (
        SELECT
          p21.t0_tag AS t0_tag,
          p21.t0_value AS t0_value,
          p21.t1_tag AS t1_tag,
          p21.t1_value AS t1_value,
          p21.t2_tag AS t2_tag,
          p21.t2_value AS t2_value
        FROM
          (
            SELECT
              p22.t0_tag AS t0_tag,
              p22.t0_value AS t0_value,
              p22.t1_tag AS t1_tag,
              p22.t1_value AS t1_value,
              p22.t2_tag AS t2_tag,
              p22.t2_value AS t2_value
            FROM
              (
                SELECT
                  p23.t0_tag AS t0_tag,
                  p23.t0_value AS t0_value,
                  p23.t1_tag AS t1_tag,
                  p23.t1_value AS t1_value,
                  p23.t2_tag AS t2_tag,
                  p23.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p24.t0_tag AS t0_tag,
                      p24.t0_value AS t0_value,
                      p24.t1_tag AS t1_tag,
                      p24.t1_value AS t1_value,
                      p24.t2_tag AS t2_tag,
                      p24.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p25.t0_tag AS t0_tag,
                          p25.t0_value AS t0_value,
                          p25.t1_tag AS t1_tag,
                          p25.t1_value AS t1_value,
                          p25.t2_tag AS t2_tag,
                          p25.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p26.t0_tag AS t0_tag,
                              p26.t0_value AS t0_value,
                              p26.t1_tag AS t1_tag,
                              p26.t1_value AS t1_value,
                              p26.t2_tag AS t2_tag,
                              p26.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_27.t0_tag AS t0_tag,
                                  fused_27.t0_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  'write'::text COLLATE "C" AS t1_value,
                                  fused_27.t2_tag AS t2_tag,
                                  fused_27.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_28 AS d
                                  ) AS fused_27
                                WHERE
                                  fused_27.t1_tag = 'string'::text
                                  AND fused_27.t1_value = 'admin'::text
                                  AND fused_27.t0_tag = 'identity:User'
                                  AND fused_27.t2_tag = 'identity:Folder'
                              ) AS p26
                          ) AS p25
                        WHERE
                          p25.t0_tag = 'identity:User'
                      ) AS p24
                    WHERE
                      p24.t1_tag = 'string'
                  ) AS p23
                WHERE
                  p23.t2_tag = 'identity:Folder'
              ) AS p22
            WHERE
              p22.t0_tag = 'identity:User'::text
              AND p22.t0_value = $1::text
          ) AS p21
        WHERE
          p21.t1_tag = 'string'::text
          AND p21.t1_value = $3::text
      ) AS p20
    WHERE
      p20.t2_tag = 'identity:Folder'::text
      AND p20.t2_value = $2::text
  ),
  pg_def_10 AS (
    SELECT
      p11.t0_tag AS t0_tag,
      p11.t0_value AS t0_value,
      p11.t1_tag AS t1_tag,
      p11.t1_value AS t1_value,
      p11.t2_tag AS t2_tag,
      p11.t2_value AS t2_value
    FROM
      (
        SELECT
          p12.t0_tag AS t0_tag,
          p12.t0_value AS t0_value,
          p12.t1_tag AS t1_tag,
          p12.t1_value AS t1_value,
          p12.t2_tag AS t2_tag,
          p12.t2_value AS t2_value
        FROM
          (
            SELECT
              p13.t0_tag AS t0_tag,
              p13.t0_value AS t0_value,
              p13.t1_tag AS t1_tag,
              p13.t1_value AS t1_value,
              p13.t2_tag AS t2_tag,
              p13.t2_value AS t2_value
            FROM
              (
                SELECT
                  p14.t0_tag AS t0_tag,
                  p14.t0_value AS t0_value,
                  p14.t1_tag AS t1_tag,
                  p14.t1_value AS t1_value,
                  p14.t2_tag AS t2_tag,
                  p14.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p15.t0_tag AS t0_tag,
                      p15.t0_value AS t0_value,
                      p15.t1_tag AS t1_tag,
                      p15.t1_value AS t1_value,
                      p15.t2_tag AS t2_tag,
                      p15.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p16.t0_tag AS t0_tag,
                          p16.t0_value AS t0_value,
                          p16.t1_tag AS t1_tag,
                          p16.t1_value AS t1_value,
                          p16.t2_tag AS t2_tag,
                          p16.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p17.t0_tag AS t0_tag,
                              p17.t0_value AS t0_value,
                              p17.t1_tag AS t1_tag,
                              p17.t1_value AS t1_value,
                              p17.t2_tag AS t2_tag,
                              p17.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_18.t0_tag AS t0_tag,
                                  fused_18.t0_value AS t0_value,
                                  fused_18.t1_tag AS t1_tag,
                                  fused_18.t1_value AS t1_value,
                                  fused_18.t2_tag AS t2_tag,
                                  fused_18.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_19 AS d
                                  ) AS fused_18
                                WHERE
                                  fused_18.t0_tag = 'identity:User'
                              ) AS p17
                          ) AS p16
                        WHERE
                          p16.t0_tag = 'identity:User'
                      ) AS p15
                    WHERE
                      p15.t1_tag = 'string'
                  ) AS p14
                WHERE
                  p14.t2_tag = 'identity:Folder'
              ) AS p13
            WHERE
              p13.t0_tag = 'identity:User'::text
              AND p13.t0_value = $1::text
          ) AS p12
        WHERE
          p12.t1_tag = 'string'::text
          AND p12.t1_value = $3::text
      ) AS p11
    WHERE
      p11.t2_tag = 'identity:Folder'::text
      AND p11.t2_value = $2::text
  ),
  pg_def_1 AS (
    SELECT
      p2.t0_tag AS t0_tag,
      p2.t0_value AS t0_value,
      p2.t1_tag AS t1_tag,
      p2.t1_value AS t1_value,
      p2.t2_tag AS t2_tag,
      p2.t2_value AS t2_value
    FROM
      (
        SELECT
          p3.t0_tag AS t0_tag,
          p3.t0_value AS t0_value,
          p3.t1_tag AS t1_tag,
          p3.t1_value AS t1_value,
          p3.t2_tag AS t2_tag,
          p3.t2_value AS t2_value
        FROM
          (
            SELECT
              p4.t0_tag AS t0_tag,
              p4.t0_value AS t0_value,
              p4.t1_tag AS t1_tag,
              p4.t1_value AS t1_value,
              p4.t2_tag AS t2_tag,
              p4.t2_value AS t2_value
            FROM
              (
                SELECT
                  p5.t0_tag AS t0_tag,
                  p5.t0_value AS t0_value,
                  p5.t1_tag AS t1_tag,
                  p5.t1_value AS t1_value,
                  p5.t2_tag AS t2_tag,
                  p5.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p6.t0_tag AS t0_tag,
                      p6.t0_value AS t0_value,
                      p6.t1_tag AS t1_tag,
                      p6.t1_value AS t1_value,
                      p6.t2_tag AS t2_tag,
                      p6.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p7.t0_tag AS t0_tag,
                          p7.t0_value AS t0_value,
                          p7.t1_tag AS t1_tag,
                          p7.t1_value AS t1_value,
                          p7.t2_tag AS t2_tag,
                          p7.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p8.t0_tag AS t0_tag,
                              p8.t0_value AS t0_value,
                              p8.t1_tag AS t1_tag,
                              p8.t1_value AS t1_value,
                              p8.t2_tag AS t2_tag,
                              p8.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_9.t0_tag AS t0_tag,
                                  fused_9.t0_value AS t0_value,
                                  fused_9.t1_tag AS t1_tag,
                                  fused_9.t1_value AS t1_value,
                                  fused_9.t2_tag AS t2_tag,
                                  fused_9.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_10 AS d
                                  ) AS fused_9
                              ) AS p8
                          ) AS p7
                        WHERE
                          p7.t0_tag = 'identity:User'
                      ) AS p6
                    WHERE
                      p6.t1_tag = 'string'
                  ) AS p5
                WHERE
                  p5.t2_tag = 'identity:Folder'
              ) AS p4
            WHERE
              p4.t0_tag = 'identity:User'::text
              AND p4.t0_value = $1::text
          ) AS p3
        WHERE
          p3.t1_tag = 'string'::text
          AND p3.t1_value = $3::text
      ) AS p2
    WHERE
      p2.t2_tag = 'identity:Folder'::text
      AND p2.t2_value = $2::text
  )
SELECT
  EXISTS (
    SELECT
      fused_0.t0_tag AS t0_tag,
      fused_0.t0_value AS t0_value,
      fused_0.t1_tag AS t1_tag,
      fused_0.t1_value AS t1_value,
      fused_0.t2_tag AS t2_tag,
      fused_0.t2_value AS t2_value
    FROM
      (
        SELECT
          d.t0_tag AS t0_tag,
          d.t0_value AS t0_value,
          d.t1_tag AS t1_tag,
          d.t1_value AS t1_value,
          d.t2_tag AS t2_tag,
          d.t2_value AS t2_value
        FROM
          pg_def_1 AS d
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value = $1::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value = $3::text
      AND fused_0.t2_tag = 'identity:Folder'::text
      AND fused_0.t2_value = $2::text
  ) AS result
-- Parameters: ["alice","team","write"]
