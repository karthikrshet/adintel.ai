/** Makes or updates the tables. The server does this itself when it starts, this is for people who want to do it before. */
import { database } from "../src/server/db";

await database();
console.log("The tables are ready.");
process.exit(0);
