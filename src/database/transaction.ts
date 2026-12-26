import type { SQLiteDatabase } from 'expo-sqlite';

let transactionQueue: Promise<void> = Promise.resolve();

/**
 * Serializes all SQLite write transactions onto a single FIFO queue so
 * concurrent calls on Android/iOS never trigger:
 * "Error: cannot start a transaction within a transaction".
 */
export function runInTransaction<T>(
  db: SQLiteDatabase,
  task: () => Promise<T>,
): Promise<T> {
  const run = async (): Promise<T> => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result;
  };

  const next = transactionQueue.then(run, run);
  transactionQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
