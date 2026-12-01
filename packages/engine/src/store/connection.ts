/** Selects a caller-owned connection, supported transaction, or configured default. */
export type ConnectionSelection<Conn, Tx = never> =
  | { readonly conn?: Conn; readonly tx?: never }
  | { readonly tx: Tx; readonly conn?: never };

/** The executor and ownership mode selected for one operation. */
export type ConnectionSession<Executor> = {
  readonly executor: Executor;
  readonly transaction: boolean;
};

/** Selects one executor for synchronous work without taking ownership of supplied connections. */
export interface ConnectionAdapter<Conn, Executor, Tx = never> {
  /**
   * Runs work on the selected executor without closing supplied connections.
   * @param selection Caller-owned input or configured default.
   * @param operation Work completed before releasing an acquired connection.
   * @returns The operation result.
   */
  withConnection<R>(
    selection: ConnectionSelection<Conn, Tx>,
    operation: (session: ConnectionSession<Executor>) => R,
  ): R;
}

/** Selects one executor until asynchronous work finishes. */
export interface ConnectionAdapterAsync<Conn, Executor, Tx = never> {
  /**
   * Runs work on the selected executor without closing supplied connections.
   * @param selection Caller-owned input or configured default.
   * @param operation Work completed before releasing an acquired connection.
   * @returns The operation result.
   */
  withConnection<R>(
    selection: ConnectionSelection<Conn, Tx>,
    operation: (session: ConnectionSession<Executor>) => Promise<R>,
  ): Promise<R>;
}

/** Invalid connection selection, rejected before acquisition or executor construction. */
export class ConnectionSelectionError extends Error {
  constructor(
    readonly code: "connection-options" | "transaction-unsupported" | "connection-default",
    message: string,
  ) {
    super(message);
    this.name = "ConnectionSelectionError";
  }
}

/**
 * Reject conflicting inputs and transactions unsupported by the adapter/store combination.
 * @param selection Caller-owned connection or transaction selection.
 * @param supportsTransactions Whether this combination can join caller-owned transactions safely.
 * @returns Nothing when selection is valid.
 */
export function validateConnectionSelection<Conn, Tx>(
  selection: ConnectionSelection<Conn, Tx>,
  supportsTransactions: boolean,
): void {
  if (selection.conn !== undefined && selection.tx !== undefined)
    throw new ConnectionSelectionError(
      "connection-options",
      "Supply either conn or tx, never both.",
    );
  if (selection.tx !== undefined && !supportsTransactions)
    throw new ConnectionSelectionError(
      "transaction-unsupported",
      "Caller-owned transactions are not supported by this adapter/store combination.",
    );
}

/**
 * Creates a synchronous connection selector; transaction statements belong to the owning store.
 * @param options Acquisition, release, executor binding, and transaction support contracts.
 * @returns An adapter that releases only connections acquired from its configured default.
 */
export function createConnectionAdapter<Conn, Executor, Tx = never>(options: {
  readonly acquire?: () => Conn;
  readonly release: (connection: Conn) => void;
  readonly executor: (connection: Conn | Tx) => Executor;
  readonly supportsTransactions: boolean;
}): ConnectionAdapter<Conn, Executor, Tx> {
  return {
    withConnection(selection, operation) {
      validateConnectionSelection(selection, options.supportsTransactions);
      const supplied = selection.tx ?? selection.conn;
      if (supplied !== undefined)
        return operation({
          executor: options.executor(supplied),
          transaction: selection.tx !== undefined,
        });
      if (!options.acquire)
        throw new ConnectionSelectionError(
          "connection-default",
          "No default database is configured; supply a supported connection selection.",
        );
      const connection = options.acquire();
      try {
        return operation({ executor: options.executor(connection), transaction: false });
      } finally {
        options.release(connection);
      }
    },
  };
}

/**
 * Creates an asynchronous selector; supplied connections and outer transactions remain caller-owned.
 * @param options Acquisition, release, executor binding, and transaction support contracts.
 * @returns An adapter that releases acquired connections after completion or failure.
 */
export function createConnectionAdapterAsync<Conn, Executor, Tx = never>(options: {
  readonly acquire?: () => Promise<Conn>;
  readonly release: (connection: Conn) => void | Promise<void>;
  readonly executor: (connection: Conn | Tx) => Executor;
  readonly supportsTransactions: boolean;
}): ConnectionAdapterAsync<Conn, Executor, Tx> {
  return {
    async withConnection(selection, operation) {
      validateConnectionSelection(selection, options.supportsTransactions);
      const supplied = selection.tx ?? selection.conn;
      if (supplied !== undefined)
        return operation({
          executor: options.executor(supplied),
          transaction: selection.tx !== undefined,
        });
      if (!options.acquire)
        throw new ConnectionSelectionError(
          "connection-default",
          "No default database is configured; supply a supported connection selection.",
        );
      const connection = await options.acquire();
      try {
        return await operation({ executor: options.executor(connection), transaction: false });
      } finally {
        await options.release(connection);
      }
    },
  };
}
