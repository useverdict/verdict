import type { MaintainedClosureSelection } from "./maintained-closure.js";
import type { TermColumns } from "../experiments/contracts.js";
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
export function closureGuard(selection: MaintainedClosureSelection): string {
  const { capability } = selection;
  return `EXISTS (SELECT 1 FROM verdict_closure_catalog WHERE closure_id=${capability.id} AND table_name=${literal(capability.table)} AND generation=${capability.generation} AND definition_key=${literal(capability.graph.key)} AND state IN ('ready','retired'))`;
}
export function closureMembership(
  selection: MaintainedClosureSelection,
  seeds: string,
  sources: readonly TermColumns[] = [],
): string {
  const table = quote(selection.capability.table);
  const restrict = (type: string, val: string) =>
    sources.length
      ? ` WHERE (${sources.map((source) => `(${type} IS ${source.typeCode} AND ${val} IS ${source.val})`).join(" OR ")})`
      : "";
  return `SELECT source_type AS t0_typeCode, source_val AS t0_val, target_type AS t1_typeCode, target_val AS t1_val FROM ${table}${restrict("source_type", "source_val")}
UNION SELECT * FROM (${seeds})${restrict("t0_typeCode", "t0_val")}
UNION SELECT c.source_type, c.source_val, s.t1_typeCode, s.t1_val FROM ${table} c JOIN (${seeds}) s ON c.target_type IS s.t0_typeCode AND c.target_val IS s.t0_val${restrict("c.source_type", "c.source_val")}`;
}
/** Walk one source-rooted predecessor tree, retaining the positive self-row's closing edge. */
export function closurePredecessors(
  selection: MaintainedClosureSelection,
  source: TermColumns,
  target: TermColumns,
  seeds: string,
  json: "json" | "jsonb",
): string {
  const table = quote(selection.capability.table);
  const sameSource = `c.source_type IS ${source.typeCode} AND c.source_val IS ${source.val}`;
  const endpoint = `c.target_type IS ${target.typeCode} AND c.target_val IS ${target.val}`;
  const candidates = `SELECT c.*, 0 AS stored FROM ${table} c WHERE ${sameSource} AND ${endpoint}
UNION ALL SELECT c.*, 1 AS stored FROM ${table} c JOIN (${seeds}) s ON c.target_type IS s.t0_typeCode AND c.target_val IS s.t0_val WHERE ${sameSource} AND s.t1_typeCode IS ${target.typeCode} AND s.t1_val IS ${target.val}`;
  return `(WITH RECURSIVE closure_candidate AS (${candidates} LIMIT 1),
closure_predecessors(node_type,node_val,pred_type,pred_val,depth,path,stored) AS (
 SELECT target_type,target_val,predecessor_type,predecessor_val,depth,${json}_array(${json}_array(target_type,CASE WHEN target_type=3 THEN CAST(target_val AS TEXT) ELSE target_val END)),stored FROM closure_candidate
 UNION ALL
 SELECT p.pred_type,p.pred_val,c.predecessor_type,c.predecessor_val,p.depth-1,${json}_insert(p.path,'$[#]',${json}_array(p.pred_type,CASE WHEN p.pred_type=3 THEN CAST(p.pred_val AS TEXT) ELSE p.pred_val END)),p.stored
 FROM closure_predecessors p LEFT JOIN ${table} c ON ${sameSource} AND c.target_type IS p.pred_type AND c.target_val IS p.pred_val AND c.depth=p.depth-1
 WHERE p.depth>0 AND ((p.depth=1 AND p.pred_type IS ${source.typeCode} AND p.pred_val IS ${source.val}) OR (p.depth>1 AND c.depth IS NOT NULL))
)
SELECT CASE WHEN EXISTS(SELECT 1 FROM closure_candidate) THEN COALESCE((SELECT ${json}_array(${json}(path),stored) FROM closure_predecessors WHERE depth=0),${json}('closure-integrity-failure')) END)`;
}
