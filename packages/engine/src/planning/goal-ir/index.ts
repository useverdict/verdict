export { compileProgram } from "./compile-program.js";
export { specialize, deriveSemanticCacheIdentity } from "./specialize.js";
export { analyzeBoundDependencies } from "./dependency-analysis.js";
export type {
  DependencyAnalysis,
  FactClassTerm,
  SignedFactDependency,
} from "./dependency-analysis.js";
export { verify } from "./verify.js";
export type * from "./types.js";
