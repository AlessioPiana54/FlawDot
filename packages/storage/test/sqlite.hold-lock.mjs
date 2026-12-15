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
// It lets go when the time is up, or when the test says so on stdin (a test that must hold the lock for as long as it
// needs, whatever the speed of the machine, gives a long time and releases it itself).
let done = false;
const finish = () => {
  if (done) {
    return;
  }
  done = true;
  db.exec("COMMIT");
  db.close();
  process.exit(0);
};
setTimeout(finish, Number(holdMs));
process.stdin.once("data", finish);
