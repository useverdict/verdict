import type { SqlCompositionShape } from "../sql-composition.js";
import type { PlanRequest } from "./build-sql-plan.js";
import type { SpecializationIdentity, TermType } from "./query-types.js";

/** Resolve positions from the captured shape without retaining request values. */
export function planArguments(
  shape: SpecializationIdentity,
  composition?: SqlCompositionShape,
): PlanRequest["arguments"][number][] {
  const args: PlanRequest["arguments"][number][] = shape.arguments.map((term, i) => {
    if (term.kind === "variable") {
      const output =
        shape.result.kind === "check"
          ? undefined
          : shape.result.outputs.find(
              (o) => o.value.kind === "variable" && o.value.variable === term.variable,
            );
      if (composition?.kind === "exists" && composition.position === i)
        return {
          outer: composition.column.split(".").map((part) => part.slice(1, -1)),
          tag: logicalType(output?.type),
          physical: composition.physicalType,
        };
      return { variable: output?.name ?? term.variable, tag: logicalType(output?.type) };
    }
    if (term.kind !== "query-slot") throw new Error("Invalid query argument");
    const slot = shape.slots.find((s) => s.id === term.slot)!;
    const tag = logicalType(slot.type);
    if (
      composition?.kind === "exists" &&
      (composition.position === i || (i === 0 && composition.actorColumn))
    ) {
      const column = composition.position === i ? composition.column : composition.actorColumn!;
      return {
        outer: column.split(".").map((part) => part.slice(1, -1)),
        tag,
        physical:
          i === composition.position ? composition.physicalType : composition.actorPhysicalType,
      };
    }
    if (i === 1 && typeof shape.actionClass === "string" && shape.result.kind !== "proof")
      return { literal: { kind: "constant", value: shape.actionClass }, tag };
    const assumption = shape.assumptions.find((a) => "slot" in a && a.slot === term.slot);
    if (assumption?.kind === "slot-value" && shape.result.kind !== "proof")
      return { literal: assumption.value, tag };
    if (assumption?.kind === "slot-other-value" || (i === 1 && shape.actionClass === null))
      return { slot: i, tag, otherLiteral: true };
    return { slot: i, tag };
  });
  return args;
}
function logicalType(type: TermType | undefined): string | undefined {
  if (!type || type.kind === "any") return;
  if (type.kind === "identity") return `identity:${type.type}`;
  return type.valueType === "number" ? "integer" : type.valueType;
}
