import type { AuthorizationClient, GeneralClient } from "../src/index.js";
import { createClient } from "../src/index.js";
import type { Backend, ProgramRuntime, RuntimeOptions } from "@useverdict/engine";

/** Compile-only assertions preserve profile-dependent operations and the program source contract. */
function profileTypes(backend: Backend<ProgramRuntime, unknown, RuntimeOptions, "read-only">) {
  const actor = { kind: "identity" as const, type: "User", id: "alice" };
  const resource = { kind: "identity" as const, type: "Document", id: "doc" };
  const authorization: AuthorizationClient<ProgramRuntime> = createClient({
    profile: "authorization",
    program: "",
    backend,
  });
  const result: boolean = authorization.authorize(actor, "read", resource);
  void result;
  const general: GeneralClient<ProgramRuntime> = createClient({
    profile: "general",
    program: "",
    backend,
  });
  general.check({ name: "authorize", terms: [actor] });
  // @ts-expect-error general construction has no authorization convenience
  general.authorize(actor, "read", resource);
  // @ts-expect-error construction requires a profile instead of inferring it from source directives
  createClient({ program: "", backend });
  createClient({
    profile: "authorization",
    backend,
    // @ts-expect-error program is the only inline source option; policy is not an alias
    policy: "",
  });
}
void profileTypes;
