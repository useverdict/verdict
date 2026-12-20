/** Explicit unsupported semantics and malformed source contracts never become denials. */
export class PostgresBackendError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PostgresBackendError";
  }
}
