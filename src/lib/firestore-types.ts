export interface StoreSnapshot {
  exists(): boolean;
  data(): unknown;
}

export interface StoreTransaction<Ref> {
  get(ref: Ref): Promise<StoreSnapshot>;
  set(ref: Ref, data: Record<string, unknown>): void;
}

export interface StoreSdk<Db, Ref, Transaction extends StoreTransaction<Ref> = StoreTransaction<Ref>> {
  doc(db: Db, path: string, ...segments: string[]): Ref;
  getDoc(ref: Ref): Promise<StoreSnapshot>;
  runTransaction<T>(db: Db, operation: (transaction: Transaction) => Promise<T>): Promise<T>;
  deleteDoc(ref: Ref): Promise<void>;
  serverTimestamp(): unknown;
}
