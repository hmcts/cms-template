import pg from "pg";

export default async function setup() {
  const url = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (err) {
    throw new Error(
      `Integration tests require Postgres at ${url}.\n` +
        `Bring it up with \`yarn deps:up\` and apply bootstrap + migrations:\n` +
        `  yarn db:bootstrap && yarn db:migrate:dev\n\n` +
        `Underlying error: ${(err as Error).message}`,
    );
  } finally {
    await client.end();
  }
}
