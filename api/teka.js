import { neon } from "@neondatabase/serverless";
import { randomBytes, createHash, scryptSync } from "node:crypto";
const key = () => randomBytes(24).toString("hex"),
  digest = (t) => createHash("sha256").update(t).digest("hex");
export async function app(req, res, q) {
  res.setHeader("Cache-Control", "no-store");
  const send = (x, n = 200) => {
    res.statusCode = n;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(x));
  };
  try {
    if (
      req.method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json") ||
      req.headers["x-teka"] !== "1"
    )
      return send({}, 403);
    let b = req.body,
      a = b.action;
    const check = (c) => {
        if (!c) throw Error("bad");
      },
      v = (k, l = 100) => {
        let t = b[k]?.trim();
        check(t && t.length <= l);
        return t;
      },
      phone = () => {
        let p = v("phone", 15);
        check(/^\d{8,15}$/.test(p));
        return p;
      };
    let cookie =
      req.headers.cookie?.match(/(?:^|; *)tk=([a-f0-9]+)/)?.[1] || "";
    const set = (t) =>
      res.setHeader(
        "Set-Cookie",
        `tk=${t}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${t ? 604800 : 0}${req.headers.host.startsWith("localhost:") ? "" : "; Secure"}`,
      );
    if (["login", "register", "password", "recover", "reset", "admin", "review"].includes(a)) {
      let k = digest(
        a + ":" + (["admin","review","password"].includes(a) ? cookie : String(b.email).trim().toLowerCase()) +
          Math.floor(Date.now() / 600000),
      );
      if (
        (
          await q(
            "insert into tk_limits values($1,1) on conflict(k) do update set n=tk_limits.n+1 returning n",
            [k],
          )
        )[0].n > 10
      )
        return send(
          { error: "Trop de tentatives. Réessaie dans 10 minutes." },
          429,
        );
    }
    if (a === "recover" || a === "reset") {
      let email = v("email").toLowerCase();
      check(/^[^\s,;@<>]+@[^\s,;@<>]+\.[^\s,;@<>]+$/.test(email));
      if (a === "recover") {
        if (!process.env.RESEND_API_KEY || !process.env.TEKA_FROM)
          return send({ error: "Envoi des e-mails non configuré." }, 503);
        let token = key().slice(0, 32);
        if (
          (
            await q(
              `insert into tk_reset select id,$2,now()+interval '15 minutes' from tk_users where id=$1 on conflict(uid) do update set code=$2,expires=excluded.expires where tk_reset.expires<now()+interval '13 minutes' returning uid`,
              [email, digest(token)],
            )
          ).length
        ) {
          let r = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + process.env.RESEND_API_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: process.env.TEKA_FROM,
              to: [email],
              subject: "TEKA · Réinitialisation",
              text: `Code personnel valable 15 minutes : ${token}. Ne le partage jamais.`,
            }),
          });
          if (!r.ok) console.error("TEKA_EMAIL_FAILED");
        }
        return send({});
      }
      check(
        typeof b.pass === "string" &&
          b.pass.length >= 12 &&
          b.pass.length <= 128,
      );
      let salt = key();
      check(
        (
          await q(
            `with used as (delete from tk_reset where uid=$1 and code=$2 and expires>now() returning uid) update tk_users set hash=$3,token=null,expires=null where id in(select uid from used) returning id`,
            [
              email,
              digest(v("code")),
              salt + ":" + scryptSync(b.pass, salt, 64).toString("hex"),
            ],
          )
        ).length,
      );
      return send({});
    }
    if (a === "login" || a === "register") {
      check(typeof b.pass === "string");
      let id = v("email").toLowerCase();
      check(
        /^.+@.+\..+$/.test(id) && b.pass?.length >= 10 && b.pass.length <= 128,
      );
      let salt = key();
      if (a === "login")
        salt =
          (
            await q("select hash from tk_users where id=$1", [id])
          )[0]?.hash.split(":")[0] || salt;
      let hash = salt + ":" + scryptSync(b.pass, salt, 64).toString("hex"),
        t = key();
      if (a === "register")
        await q("insert into tk_users(id,hash) values($1,$2)", [id, hash]);
      if (
        !(
          await q(
            "update tk_users set token=$3,expires=now()+interval '7 days' where id=$1 and hash=$2 returning id",
            [id, hash, digest(t)],
          )
        ).length
      )
        return send({ error: "Identifiants incorrects" }, 401);
      set(t);
      return send({});
    }
    if (a === "store") {
      let s = (
        await q("select id,name,bio,phone,color from tk_shop where id=$1", [
          v("shop"),
        ])
      )[0];
      check(s);
      return send({
        s,
        items: await q(
          "select id,title,price,currency,kind,descr,media,stock,sku,gallery from tk_item where shop=$1 and active",
          [s.id],
        ),
      });
    }
    if (a === "order") {
      let n = Number(b.qty),
        id = key(),
        sec = key();
      check(Number.isInteger(n) && n > 0 && n <= 99);
      if (
        !(
          await q(
            "with taken as (update tk_item set stock=stock-$4::int where id=$6 and active and (stock is null or stock>=$4::int) returning id,price,currency,stock) insert into tk_orders(id,item,buyer,phone,qty,amount,currency,secret,reserved) select $1,id,$2,$3,$4::int,price::bigint*$4::int,currency,$5,stock is not null from taken returning id",
            [id, v("buyer"), phone(), n, digest(sec), v("item")],
          )
        ).length
      )
        return send(
          { error: "Quantité indisponible. Actualise la fiche." },
          409,
        );
      return send({ sec });
    }
    if (a === "checkout") {
      let lines = b.lines,
        sec = key();
      check(
        Array.isArray(lines) &&
          lines.length > 0 &&
          lines.length <= 40 &&
          lines.every(
            (l) =>
              l &&
              typeof l.id === "string" &&
              Number.isInteger(l.qty) &&
              l.qty >= 1 &&
              l.qty <= 99 &&
              Number.isInteger(l.price) &&
              ["USD", "CDF"].includes(l.currency),
          ) &&
          new Set(lines.map((l) => l.id)).size === lines.length,
      );
      let dest =
        b.mode === "pickup"
          ? "Retrait"
          : b.mode === "online"
            ? "En ligne"
            : "Livraison · " +
              ["city", "area", "address"].map((k) => v(k)).join(" · ");
      let rows = await q(
        `with locked as materialized (
 select i.id,i.price,i.currency,i.stock,l.qty,l.lineid from tk_item i join jsonb_to_recordset($1::jsonb) l(id text,qty int,price int,currency text,lineid text) on i.id=l.id
 where shop=$2 and active and i.price=l.price and i.currency=l.currency and (i.stock is null or i.stock>=l.qty) and ($8::text<>'online' or kind<>'Physique') order by i.id for update of i),
taken as (update tk_item i set stock=i.stock-l.qty from locked l where i.id=l.id and (select count(*) from locked)=$3 returning l.*)
insert into tk_orders(id,item,buyer,phone,qty,amount,currency,secret,destination,reserved) select lineid,id,$4,$5,qty,price::bigint*qty,currency,$6,$7,stock is not null from taken returning id`,
        [
          JSON.stringify(lines.map((l) => ({ ...l, lineid: key() }))),
          v("shop"),
          lines.length,
          v("buyer"),
          phone(),
          digest(sec),
          dest,
          b.mode,
        ],
      );
      if (!rows.length)
        return send(
          { error: "Prix ou disponibilité modifiés. Actualise la boutique." },
          409,
        );
      return send({ sec });
    }
    const ref = () => {
      let r = v("reference", 48);
      check(/^[a-zA-Z0-9-]{5,48}$/.test(r));
      return r;
    };
    if (a === "download") {
      let f = (
        await q(
          `select data from tk_pdf join tk_orders using(item) where secret=$1 and item=$2 and stage in (1,2)`,
          [digest(v("sec")), v("item")],
        )
      )[0];
      if (!f) return send({ error: "Accès refusé" }, 403);
      return send(f);
    }
    if (a === "claim") {
      check(
        (
          await q(
            `insert into tk_claim select distinct secret,$2 from tk_orders where secret=$1 and stage=0 on conflict(secret) do update set reference=$2 returning secret`,
            [digest(v("sec")), ref()],
          )
        ).length,
      );
      return send({});
    }
    if (a === "track") {
      let lines = await q(
        `select o.item,exists(select 1 from tk_pdf where item=o.item) as pdf,(select network from tk_wallet where shop=s.id) as network,(select number from tk_wallet where shop=s.id) as wallet,(select reference from tk_claim where secret=o.secret) as reference,stage,amount,o.currency,title,qty,destination,s.phone,case when stage in (1,2) then asset end asset from tk_orders o join tk_item i on i.id=o.item join tk_shop s on s.id=i.shop where secret=$1 order by title`,
        [digest(v("sec"))],
      );
      check(lines.length);
      return send({ lines, ref: digest(b.sec).slice(0, 12) });
    }
    let uid = (
      await q("select id from tk_users where token=$1 and expires>now()", [
        digest(cookie),
      ])
    )[0]?.id;
    if (!uid) return send({ error: "Connexion requise" }, 401);
    const admin =
      !!process.env.TEKA_ADMIN_KEY &&
      process.env.TEKA_ADMIN_KEY.length >= 32 &&
      uid === process.env.TEKA_ADMIN_EMAIL;
    if (a === "password") {
      let old = (await q("select hash from tk_users where id=$1", [uid]))[0]
          .hash,
        salt = old.split(":")[0];
      check(
        typeof b.old === "string" &&
          b.old.length <= 128 &&
          typeof b.pass === "string" &&
          b.pass.length >= 12 &&
          b.pass.length <= 128 &&
          b.old !== b.pass,
      );
      check(old === salt + ":" + scryptSync(b.old, salt, 64).toString("hex"));
      let fresh = key();
      check(
        (
          await q(
            "with revoked as (delete from tk_reset where uid=$2) update tk_users set hash=$1,token=null,expires=null where id=$2 and hash=$3 returning id",
            [
              fresh + ":" + scryptSync(b.pass, fresh, 64).toString("hex"),
              uid,
              old,
            ],
          )
        ).length,
      );
      set("");
      return send({});
    }
    if (a === "admin" || a === "review") {
      if (
        !admin ||
        digest(String(b.code)) !== digest(process.env.TEKA_ADMIN_KEY)
      )
        return send({ error: "Accès refusé" }, 403);
      if (a === "review") {
        check(["approved", "rejected"].includes(b.status));
        check(
          (
            await q(
              `with reviewed as (update tk_bill set status=$2,reviewed=now() where id=$1 and status='pending' returning shop,status), activation as (insert into tk_plan select shop,now()+interval '30 days' from reviewed where status='approved' on conflict(shop) do update set until_at=greatest(tk_plan.until_at,now())+interval '30 days') select shop from reviewed`,
              [v("id"), b.status],
            )
          ).length,
        );
      }
      return send({
        bills: await q(
          `select id,shop,reference,status,created from tk_bill order by (status='pending') desc,created desc limit 200`,
          [],
        ),
      });
    }
    if (a === "logout") {
      set("");
      await q("update tk_users set token=null where id=$1", [uid]);
      return send({});
    }
    if (a === "shop") {
      let slug = v("slug", 45);
      check(/^[a-z0-9-]{3,45}$/.test(slug) && /^#[a-f0-9]{6}$/i.test(b.color));
      await q(
        "insert into tk_shop values($1,$2,$3,$4,$5,$6) on conflict(owner) do update set name=$3,bio=$4,phone=$5,color=$6",
        [slug, uid, v("name"), v("bio", 250), phone(), b.color],
      );
    }
    let s = (await q("select * from tk_shop where owner=$1", [uid]))[0];
    if (!s) return send({ uid });
    const target = process.env.TEKA_PRO_WALLET || "",
      plan =
        (
          await q(
            "select until_at,until_at>now() as pro from tk_plan where shop=$1",
            [s.id],
          )
        )[0] || {};
    if (a === "billing")
      return send({
        admin,
        target,
        plan,
        wallet: (await q("select * from tk_wallet where shop=$1", [s.id]))[0],
        history: await q(
          "select status,reference,created from tk_bill where shop=$1 order by created desc limit 10",
          [s.id],
        ),
      });
    if (a === "subscribe") {
      check(target);
      await q("insert into tk_bill(id,shop,reference) values($1,$2,$3)", [
        key(),
        s.id,
        ref(),
      ]);
      return send({});
    }
    if (a === "wallet") {
      check(["M-Pesa", "Airtel Money"].includes(b.network));
      await q(
        "insert into tk_wallet values($1,$2,$3) on conflict(shop) do update set network=$2,number=$3",
        [s.id, b.network, phone()],
      );
      return send({});
    }
    if (a === "pdf") {
      check(
        plan.pro &&
          typeof b.data === "string" &&
          b.data.length <= 1400000 &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(b.data) &&
          Buffer.from(b.data, "base64").subarray(0, 5).toString() === "%PDF-",
      );
      check(
        (
          await q(
            `insert into tk_pdf select id,$3 from tk_item where shop=$1 and id=$2 and kind in ('Digital','Formation') and asset is null and not exists(select 1 from tk_orders where item=$2) on conflict do nothing returning item`,
            [s.id, v("id"), b.data],
          )
        ).length,
      );
      return send({});
    }
    if (a === "item") {
      let stock = b.stock == null || b.stock === "" ? null : Number(b.stock),
        sku = b.sku?.trim() || null,
        gallery = b.gallery?.trim() || "";
      check(
        stock === null ||
          (Number.isInteger(stock) && stock >= 0 && stock <= 1000000),
      );
      check(!sku || sku.length <= 48);
      check(
        !gallery ||
          (gallery.split("\n").length <= 5 &&
            gallery
              .split("\n")
              .every(
                (u) =>
                  /^https:\/\/[^\s]{1,1500}$/.test(u) ||
                  ["0.jpg", "1.jpg", "2.jpg"].includes(u),
              )),
      );
      let p = Number(b.price);
      check(
        Number.isInteger(p) &&
          p > 0 &&
          p <= 1e9 &&
          ["USD", "CDF"].includes(b.currency) &&
          ["Physique", "Digital", "Service", "Formation"].includes(b.kind),
      );
      check(
        /^https:\/\/[^\s]+$/i.test(b.media) ||
          ["1.jpg", "0.jpg", "2.jpg", "sac.mp4"].includes(b.media),
      );
      check(!b.asset || /^https:\/\/[^\s]+$/i.test(b.asset));
      if (b.edit) {
        check(
          (
            await q(
              `update tk_item set title=$3,price=$4,currency=$5,kind=$6,descr=$7,media=$8,asset=$9,stock=$10,sku=$11,gallery=$12 where (not exists(select 1 from tk_pdf where item=$1) or (kind=$6 and $9::text is null)) and (stock is not distinct from $13::int) and id=$1 and shop=$2 and ((title=$3 and kind=$6 and asset is not distinct from $9) or not exists(select 1 from tk_orders where item=$1)) returning id`,
              [
                v("edit"),
                s.id,
                v("title"),
                p,
                b.currency,
                b.kind,
                v("descr", 1500),
                v("media", 2000),
                b.asset || null,
                stock,
                sku,
                gallery,
                b.previous || null,
              ],
            )
          ).length,
        );
      } else
        await q(
          "insert into tk_item(id,shop,title,price,currency,kind,descr,media,asset,active,stock,sku,gallery) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
          [
            key().slice(0, 16),
            s.id,
            v("title"),
            p,
            b.currency,
            b.kind,
            v("descr", 1500),
            v("media", 2000),
            b.asset || null,
            !b.draft,
            stock,
            sku,
            gallery,
          ],
        );
    }
    if (a === "toggle")
      await q("update tk_item set active=not active where shop=$1 and id=$2", [
        s.id,
        v("id"),
      ]);
    if (a === "advance" || a === "cancel") {
      let stage = a === "cancel" ? 0 : Number(b.stage);
      check([0, 1].includes(stage));
      let changed = await q(
        `with changed as (update tk_orders set stage=$4 where secret=(select secret from tk_orders where id=$1) and stage=$2 and item in (select id from tk_item where shop=$3) returning item,qty,reserved), restored as (update tk_item i set stock=i.stock+c.qty from changed c where i.id=c.item and c.reserved and $4=3) select item from changed`,
        [v("id"), stage, s.id, a === "cancel" ? 3 : stage + 1],
      );
      check(changed.length);
    }
    return send({
      uid,
      s,
      items: await q(
        "select *,exists(select 1 from tk_pdf where item=tk_item.id) as pdf from tk_item where shop=$1",
        [s.id],
      ),
      orders: await q(
        "select o.*,(select reference from tk_claim where secret=o.secret) as reference,left(secret,12) as ref,title from tk_orders o join tk_item i on i.id=o.item where shop=$1",
        [s.id],
      ),
    });
  } catch (e) {
    if (e.message !== "bad" && e.code !== "23505") {
      console.error(
        "TEKA_DIRECT",
        { "42P01": "TABLE_ABSENTE", 42501: "DROITS", "28P01": "AUTH" }[
          e.code
        ] || "REQUETE",
      );
      return send({ error: "Service indisponible" }, 503);
    }
    send(
      {
        error:
          e.code === "23505"
            ? req.body?.action === "item"
              ? "Référence déjà utilisée"
              : ["subscribe", "review"].includes(req.body?.action)
                ? "Demande en attente ou référence déjà approuvée"
                : "Adresse déjà utilisée"
            : e.message === "bad"
              ? "Données invalides ou lien introuvable"
              : "Service indisponible",
      },
      400,
    );
  }
}
export default function handler(req, res) {
  let sql;
  try {
    sql = neon(process.env.TEKA_DATABASE_URL?.trim());
  } catch {
    console.error("TEKA_DIRECT CONFIG");
    return res.status(503).json({ error: "Service indisponible" });
  }
  return app(req, res, (text, args) => sql.query(text, args));
}
