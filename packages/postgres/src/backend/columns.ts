import type { PostgresFactSource } from "./config.js";
type NativeType = PostgresFactSource["terms"][number]["physicalType"];
export type Storage = NativeType | null | undefined;
type NativeSql = { sql: string; type: NativeType; inheritsC?: true };

/** Accept canonical UUID text without PostgreSQL's permissive normalization. */
export function uuidFromText(text: NativeSql): string {
  return `CASE WHEN ${text.sql}${text.inheritsC ? "" : ' COLLATE "C"'} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN ${text.sql}::uuid END`;
}
