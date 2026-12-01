export type OperationLease = {
  readonly ready?: Promise<void>;
  readonly release: () => void | Promise<void>;
};
export type OperationLeaseProvider = {
  readonly acquireOperationLease?: () => OperationLease;
};

/** Acquires before capability discovery; reclamation cannot overlap a leased statement. */
export function withOperationLease<T>(provider: OperationLeaseProvider, operation: () => T): T {
  const lease = provider.acquireOperationLease?.();
  try {
    if (lease?.ready) throw Error("Synchronous evaluation cannot wait for closure reclamation");
    return operation();
  } finally {
    lease?.release();
  }
}
export async function withOperationLeaseAsync<T>(
  provider: OperationLeaseProvider,
  operation: () => Promise<T>,
): Promise<T> {
  const lease = provider.acquireOperationLease?.();
  try {
    if (lease?.ready) await lease.ready;
    return await operation();
  } finally {
    await lease?.release();
  }
}

/** The store owns one lease domain for its physical generations. */
export class OperationLeaseOwner {
  private active = 0;
  private reclaiming: Promise<void> | undefined;
  acquire(): OperationLease & { readonly release: () => void } {
    this.active++;
    let released = false;
    return {
      ready: this.reclaiming,
      release: () => {
        if (!released) {
          released = true;
          this.active--;
        }
      },
    };
  }
  beginReclamation(): (() => void) | undefined {
    if (this.active || this.reclaiming) return undefined;
    let finish!: () => void;
    this.reclaiming = new Promise<void>((resolve) => {
      finish = resolve;
    });
    return () => {
      this.reclaiming = undefined;
      finish();
    };
  }
}
