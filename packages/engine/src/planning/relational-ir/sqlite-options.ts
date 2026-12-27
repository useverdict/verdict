export type SqliteLoweringOptions = {
  readonly inlinePolicyLiterals?: boolean;
  /** Reuses equal immutable program components. Dynamic query/context origins remain separate. Defaults to true. */
  readonly policyLiteralParameterReuse?: boolean;
  /** Removes eligible unary SQL wrappers and neutral zero-column joins. Defaults to true. */
  readonly unaryFusion?: boolean;
};
