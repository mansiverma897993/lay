const localStores = new WeakMap();

export function asStore(db) {
  if (typeof db.one === 'function') return db;
  if (localStores.has(db)) return localStores.get(db);

  let tail = Promise.resolve();
  function exclusive(operation) {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  }

  const statements = {
    one: (sql, ...args) => db.prepare(sql).get(...args),
    all: (sql, ...args) => db.prepare(sql).all(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
  };
  const store = {
    one: (...args) => exclusive(() => statements.one(...args)),
    all: (...args) => exclusive(() => statements.all(...args)),
    run: (...args) => exclusive(() => statements.run(...args)),
    transaction: operation => exclusive(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await operation(statements);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }),
  };
  localStores.set(db, store);
  return store;
}

export function remoteStore(client) {
  function statements(connection) {
    const execute = (sql, args) => connection.execute({sql, args});
    return {
      async one(sql, ...args) {return (await execute(sql, args)).rows[0];},
      async all(sql, ...args) {return (await execute(sql, args)).rows;},
      async run(sql, ...args) {
        const result = await execute(sql, args);
        return {changes: result.rowsAffected, lastInsertRowid: result.lastInsertRowid === undefined ? undefined : Number(result.lastInsertRowid)};
      },
    };
  }
  return {
    ...statements(client),
    async transaction(operation) {
      const transaction = await client.transaction('write');
      try {
        const result = await operation(statements(transaction));
        await transaction.commit();
        return result;
      } catch (error) {
        if (!transaction.closed) await transaction.rollback();
        throw error;
      } finally {
        transaction.close();
      }
    },
  };
}
