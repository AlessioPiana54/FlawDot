// A helper process of the tests (see `sqlite.support.ts`): it holds a lock on a database file, so that the test can
// show that another process waits for it. usage: node sqlite.hold-lock.mjs <file> <BEGIN ...> <holdMs> [sql]
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
const [file, begin, holdMs, sql] = process.argv.slice(2);
const db = new DatabaseSync(file, { timeout: 5000 });
db.exec(begin);
if (sql) {
  db.exec(sql);
}
process.stdout.write("locked\n");
setTimeout(() => {
  db.exec("COMMIT");
  db.close();
}, Number(holdMs));
