import { existsSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  Bindings,
  ContextDeclaration,
  EvaluationOptions,
  Fact,
  Query,
  Rule,
} from "@useverdict/engine";
import {
  compile,
  createFactSources,
  parseAndCompileProgram,
  parseProgram,
} from "@useverdict/language";
import { createPostgresCapabilities } from "@useverdict/postgres/compile";
import type { PostgresFactSource } from "@useverdict/postgres";
import type { SqliteFactSource } from "@useverdict/sqlite";

export type Invocation = {
  readonly query: string | Query;
  readonly options?: EvaluationOptions;
} & (
  | { readonly mode: "check"; readonly expected: boolean }
  | {
      readonly mode: "bindings";
      readonly expected: readonly Bindings[];
      readonly multiplicity?: "set";
    }
);

export const targets = ["sqlite-split", "embedded-postgres", "embedded-sqlite"] as const;
export type Target = (typeof targets)[number];
export type Fixture = {
  readonly target: Target;
  readonly inputsFrom?: string;
  readonly rules?: Rule[];
  readonly datasets: Readonly<Record<string, string | readonly Fact[]>>;
};

export type PostgresFixture = {
  readonly sources: readonly PostgresFactSource[];
  readonly contextDeclarations: readonly ContextDeclaration[];
  readonly schema?: string;
};

export type SqliteDirectFixture = {
  readonly sources: readonly SqliteFactSource[];
  readonly schema?: string;
};

type LoadedFixture = Omit<Fixture, "datasets" | "rules"> & {
  readonly rules: Rule[];
  readonly program?: string;
  readonly postgres?: PostgresFixture;
  readonly sqliteDirect?: SqliteDirectFixture;
  readonly datasets: Readonly<Record<string, readonly Fact[]>>;
};

/** Derive a stable case namespace from the test file's parent folder. */
export function fixtureName(moduleUrl: string): string {
  return basename(dirname(fileURLToPath(moduleUrl)));
}

/** Resolve one fixture selected by a test, including authored policy and named datasets. */
export function loadFixture(moduleUrl: string, fixture: Fixture): LoadedFixture {
  const name = fixtureName(moduleUrl);
  const folder = new URL("./", moduleUrl);
  const target = fixture.target;
  const inputFolder =
    fixture.inputsFrom === undefined ? folder : sharedInputs(folder, fixture.inputsFrom);
  const program =
    fixture.rules === undefined
      ? readFileSync(new URL("policy.vd", inputFolder), "utf8")
      : undefined;
  const document =
    program === undefined
      ? undefined
      : parseAndCompileProgram(program, { profile: "general", negation: "unrestricted" });
  let postgres: PostgresFixture | undefined;
  let sqliteDirect: SqliteDirectFixture | undefined;
  if (target === "embedded-postgres") {
    if (document?.database !== "postgres")
      throw new Error(`PostgreSQL suite needs a mapped PostgreSQL policy: ${name}`);
    postgres = {
      contextDeclarations: document.contextDeclarations,
      sources: createPostgresCapabilities({ sources: createFactSources(document, "postgres") })
        .sources,
      ...(existsSync(new URL("schema.sql", folder))
        ? { schema: readFileSync(new URL("schema.sql", folder), "utf8") }
        : {}),
    };
  }
  if (target === "embedded-sqlite") {
    if (document?.database !== "sqlite")
      throw new Error(`SQLite Direct suite needs a mapped SQLite policy: ${name}`);
    const schemaUrl = new URL("schema.sql", folder);
    sqliteDirect = {
      sources: createFactSources(document, "sqlite"),
      ...(existsSync(schemaUrl) ? { schema: readFileSync(schemaUrl, "utf8") } : {}),
    };
  }
  return {
    ...fixture,
    program,
    postgres,
    sqliteDirect,
    datasets: Object.fromEntries(
      Object.entries(fixture.datasets).map(([id, dataset]) => [
        id,
        typeof dataset === "string" ? readDataset(inputFolder, dataset) : dataset,
      ]),
    ),
    rules: document?.clauses ?? fixture.rules!,
  };
}

/** Reuse a sibling's authored policy and data files. */
function sharedInputs(folder: URL, sibling: string): URL {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sibling))
    throw new Error(`Invalid shared input suite: ${sibling}`);
  return new URL(`../${sibling}/`, folder);
}

/** Combine a test's named datasets in seed order. */
export function selectFacts(fixture: LoadedFixture, ids: readonly string[]): Fact[] {
  if (!ids.length || new Set(ids).size !== ids.length)
    throw new Error("Select one or more distinct datasets");
  return ids.flatMap((id) => {
    if (!Object.hasOwn(fixture.datasets, id)) throw new Error(`Unknown dataset: ${id}`);
    return fixture.datasets[id];
  });
}

/** Parse a Verdict fact file in seed order, preserving duplicate rows for the target store. */
function readDataset(folder: URL, file: string): Fact[] {
  if (!/^[a-z0-9][a-z0-9_-]*\.vd$/i.test(file))
    throw new Error(`Expected a dataset filename ending in .vd: ${file}`);
  const path = new URL(`datasets/${file}`, folder);
  const source = readFileSync(path, "utf8");
  try {
    const parsed = parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    const {
      clauses,
      database,
      factDeclarations,
      assertions,
      mutations,
      queries,
      queryBlocks,
      tests,
    } = parsed.program;
    if (
      database ||
      factDeclarations.length ||
      assertions.length ||
      mutations.length ||
      queries.length ||
      queryBlocks.length ||
      tests.length
    )
      throw new Error("Dataset files accept only facts");
    return clauses.map((clause) => {
      const { head, body } = compile(clause);
      const terms = head.terms.filter(
        (term) => term.kind === "constant" || term.kind === "identity",
      );
      if (body || terms.length !== head.terms.length)
        throw new Error(`Expected a ground fact at offset ${clause.span.start}`);
      return { name: head.name, terms };
    });
  } catch (cause) {
    throw new Error(`Invalid Verdict dataset ${path.pathname}`, { cause });
  }
}
