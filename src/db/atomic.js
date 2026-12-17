// Capacitor normally wraps each run. Disable that wrapper inside our transaction.
export async function atomic(connection, work, signal) {
  function checkCancelled() {
    if (signal?.aborted) throw new Error('restore-timeout');
  }
  checkCancelled();
  await connection.beginTransaction();
  try {
    const db = {
      run(sql, params) {
        checkCancelled();
        return connection.run(sql, params, false);
      },
      query: (sql, params) => connection.query(sql, params),
    };
    const result = await work(db);
    checkCancelled();
    await connection.commitTransaction();
    return result;
  } catch (error) {
    try { await connection.rollbackTransaction(); } catch { /* retain original failure */ }
    throw error;
  }
}
