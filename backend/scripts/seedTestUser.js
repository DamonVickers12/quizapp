import bcrypt from "bcryptjs";
import { pool } from "../db.js";

const username = process.env.TEST_USERNAME || "grader";
const email = process.env.TEST_EMAIL || "grader@example.com";
const password = process.env.TEST_PASSWORD || "Project2!";
const hash = await bcrypt.hash(password, 12);

await pool.query(
  `INSERT INTO users (username, email, password)
   VALUES ($1, $2, $3)
   ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, username = EXCLUDED.username`,
  [username, email, hash]
);

await pool.end();

console.log(`Seeded test user: ${email} / ${password}`);
