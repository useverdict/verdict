import type {
  ConnectionSelection,
  ConnectionSession,
  ConnectionAdapterAsync,
} from "@useverdict/engine/internal";

/** SQL bound to a single database session. */
export type PostgresBoundSession = {
  query(sql: string, values: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

/** Uses a driver-native savepoint when SQL savepoints cannot isolate driver errors. */
export type PostgresSavepointSession = PostgresBoundSession & {
  savepoint?<T>(operation: (session: PostgresBoundSession) => Promise<T>): Promise<T>;
};

/** Selects a native connection or an existing caller-owned transaction. */
export type PostgresConnectionSelection<Conn, Tx> = ConnectionSelection<Conn, Tx>;

/** One reserved connection for the lifetime of an operation. */
export type PostgresSession = ConnectionSession<PostgresSessionExecutor>;

/** Normalizes driver queries and releases only connections acquired from the configured default. */
export type PostgresTransactionContext<Tx> = {
  readonly tx: Tx;
  readonly sql: PostgresSessionExecutor;
};

/** Driver-owned transactions and caller-owned savepoints retain native handle types. */
export type PostgresAdapter<Conn, Tx> = ConnectionAdapterAsync<
  Conn,
  PostgresSessionExecutor,
  Tx
> & {
  /** Runs an owned snapshot on a reserved connection, with driver-specific error isolation. */
  snapshotTransaction?<R>(
    selection: { readonly conn?: Conn },
    operation: (sql: PostgresSessionExecutor) => Promise<R>,
  ): Promise<R>;
  transaction<R>(
    selection: PostgresConnectionSelection<Conn, Tx>,
    operation: (context: PostgresTransactionContext<Tx>) => Promise<R>,
  ): Promise<R>;
};

export type PostgresSessionExecutor = PostgresSavepointSession & {
  readonly connection: "dedicated";
};
