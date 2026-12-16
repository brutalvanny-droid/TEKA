import { PGlite } from "@electric-sql/pglite";
import { app } from "./api/teka.js";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const db = new PGlite();
await db.exec(fs.readFileSync("schema.sql", "utf8"));
await db.exec(fs.readFileSync("stock6.sql", "utf8"));
let q = async (s, p) => (await db.query(s, p)).rows;
await q("insert into tk_users values('u','x',$1,now()+interval '1 hour')", [
  createHash("sha256").update("abc").digest("hex"),
]);
await q("insert into tk_shop(id,owner) values('test','u')");
async function call(body, status = 200) {
  let data,
    r = {
      setHeader() {},
      end(t) {
        data = JSON.parse(t);
      },
    };
  await app(
    {
      body,
      method: "POST",
      headers: {
        host: "localhost:8091",
        "content-type": "application/json",
        "x-teka": "1",
        cookie: "tk=abc",
      },
    },
    r,
    q,
  );
  assert.equal(r.statusCode, status, JSON.stringify(data));
  return data;
}
await db.exec(fs.readFileSync("suite11.sql", "utf8"));
let code = "test".repeat(12);
Object.assign(process.env, {
  TEKA_ADMIN_EMAIL: "u",
  TEKA_ADMIN_KEY: code,
  TEKA_PRO_WALLET: "test",
});
await call({ action: "wallet", network: "M-Pesa", phone: "243000000001" });
let item = (
  await call({
    action: "item",
    title: "Guide",
    kind: "Digital",
    media: "1.jpg",
    descr: "Livre",
    price: 3,
    currency: "USD",
  })
).items[0].id;
let pdf = {
  action: "pdf",
  id: item,
  data: Buffer.from("%PDF-1.4 test").toString("base64"),
};
await call(pdf, 400);
await call({ action: "subscribe", reference: "ABC123" });
await call({ action: "admin", code: "bad" }, 403);
let id = (await call({ action: "admin", code })).bills[0].id,
  review = { action: "review", id, status: "approved", code };
await call(review);
await call(review, 400);
assert((await call({ action: "billing" })).plan.pro);
await call(pdf);
let { sec } = await call({
  action: "order",
  item,
  qty: 1,
  buyer: "Client",
  phone: "243000000000",
});
await call({ action: "claim", sec, reference: "XX999" });
let t = (await call({ action: "track", sec })).lines[0];
assert(t.pdf && t.reference === "XX999" && t.stage === 0 && t.wallet);
let file = { action: "download", item, sec };
await call(file, 403);
await call({
  action: "advance",
  stage: 0,
  id: (await q("select id from tk_orders"))[0].id,
});
assert.equal((await call(file)).data, pdf.data);
await call({ ...file, sec: "bad" }, 403);
await q("insert into tk_reset values('u',$1,now()+interval '10 minutes')", [
  createHash("sha256").update("once").digest("hex"),
]);
let reset = {
  action: "reset",
  email: "u@test.cd",
  pass: "changeMe-test!",
  code: "once",
};
await q("insert into tk_users(id,hash) values('u@test.cd','x')");
await q("update tk_reset set uid='u@test.cd'");
await call(reset);
await call(reset, 400);
await call({ action: "login", email: reset.email, pass: reset.pass });
await call({ action: "logout" });
await call({ action: "billing" }, 401);
console.log("V8–11 OK");
await db.close();
