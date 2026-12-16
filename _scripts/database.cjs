// Run against the selected branch with pg installed and DATABASE_URL supplied by the operator.
const { Client } = require("pg");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    if (process.argv.includes("--migrate")) {
      await db.query(
        await readFile(
          path.join(__dirname, "../db/migrations/001_dashboard.sql"),
          "utf8",
        ),
      );
      await db.query(
        await readFile(
          path.join(__dirname, "../db/seed/001_content.sql"),
          "utf8",
        ),
      );
    }
    if (
      process.argv.includes("--migrate") ||
      process.argv.includes("--upgrade")
    )
      await db.query(
        await readFile(
          path.join(__dirname, "../db/migrations/002_order_and_navigation.sql"),
          "utf8",
        ),
      );
    if (
      process.argv.includes("--migrate") ||
      process.argv.includes("--directory")
    )
      await db.query(
        await readFile(
          path.join(__dirname, "../db/migrations/003_staff_directory.sql"),
          "utf8",
        ),
      );
    if (process.argv.includes("--migrate") || process.argv.includes("--workspace"))
      await db.query(await readFile(path.join(__dirname, "../db/migrations/004_workspace.sql"), "utf8"));
    if (process.argv.includes("--migrate") || process.argv.includes("--remove-staff"))
      await db.query(await readFile(path.join(__dirname, "../db/migrations/005_remove_staff.sql"), "utf8"));
    if (process.env.CMS_ADMIN_EMAIL) {
      const account = await db.query(
        'select id from neon_auth."user" where lower(email)=lower($1)',
        [process.env.CMS_ADMIN_EMAIL],
      );
      if (account.rowCount !== 1)
        throw Error("Create the Neon Auth identity first.");
      await db.query(
        "insert into public.cms_staff(user_id,role) values($1,'admin') on conflict(user_id) do update set role='admin',enabled=true",
        [account.rows[0].id],
      );
    }
    if (process.argv.includes("--test")) {
      await db.query(
        await readFile(
          path.join(__dirname, "../db/policies/check.sql"),
          "utf8",
        ),
      );
      await db.query(await readFile(path.join(__dirname, "../db/policies/workspace.sql"), "utf8"));
    }
    console.log(
      (
        await db.query(
          "select kind,count(*) from public.cms_content group by kind order by kind",
        )
      ).rows,
    );
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
