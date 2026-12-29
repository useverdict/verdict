export const compilerStageCatalog = [
  {
    id: "lowering.clauses",
    label: "Clause selection",
    purpose: "Resolve producers and demand variants.",
  },
  {
    id: "lowering.sql-plan",
    label: "SQL planning",
    purpose: "Build structured select blocks and recursive inputs.",
  },
  {
    id: "policy.capture",
    label: "Policy capture",
    purpose: "Normalize source rules into clauses.",
  },
  {
    id: "lowering.sqlite-render",
    label: "SQLite rendering",
    purpose: "Emit SQLite from the structured plan.",
  },
  {
    id: "lowering.postgres-render",
    label: "PostgreSQL rendering",
    purpose: "Emit PostgreSQL from the structured plan.",
  },
] as const;

export type CompilerStageId = (typeof compilerStageCatalog)[number]["id"];
export type CompilerStageStatus = "ran" | "reused" | "skipped";
export interface CompilerObserver {
  enter(stage: CompilerStageId): void;
  exit(stage: CompilerStageId, status: CompilerStageStatus): void;
  artifact?(stage: CompilerStageId, value: unknown): void;
}

let activeObserver: CompilerObserver | undefined;

/** Observe synchronous compiler calls in this scope; nested scopes restore their parent observer. */
export function withCompilerObserver<T>(observer: CompilerObserver, operation: () => T): T {
  const previous = activeObserver;
  activeObserver = observer;
  try {
    return operation();
  } finally {
    activeObserver = previous;
  }
}

/** Run one compiler-owned stage without reading a clock; observers receive balanced nested events. */
export function compilerStage<T>(
  stage: CompilerStageId,
  operation: () => T,
  status: CompilerStageStatus | ((value: T) => CompilerStageStatus) = "ran",
): T {
  const observer = activeObserver;
  if (!observer) return operation();
  observer.enter(stage);
  let result: T;
  let completed = false;
  try {
    result = operation();
    completed = true;
    observer.artifact?.(stage, result);
    return result;
  } finally {
    observer.exit(
      stage,
      typeof status === "function" ? (completed ? status(result!) : "ran") : status,
    );
  }
}

/** Report an ineligible pass without executing its transformation. */
export function skippedCompilerStage(stage: CompilerStageId): void {
  if (!activeObserver) return;
  activeObserver.enter(stage);
  activeObserver.exit(stage, "skipped");
}
