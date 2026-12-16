CREATE TABLE IF NOT EXISTS tk_users(id text primary key,hash text not null,token text,expires timestamptz);
CREATE TABLE IF NOT EXISTS tk_shop(id text primary key,owner text unique references tk_users,name text,bio text,phone text,color text);
CREATE TABLE IF NOT EXISTS tk_item(id text primary key,shop text references tk_shop,title text,price int,currency text,kind text,descr text,media text,asset text,active boolean default true);
CREATE TABLE IF NOT EXISTS tk_orders(id text primary key,item text references tk_item,buyer text,phone text,qty int,amount bigint,currency text,stage int default 0,secret text);
INSERT INTO tk_shop VALUES('grace',null,'Grâce Fashion','Lubumbashi · Collection de démonstration','','#075940') ON CONFLICT DO NOTHING;
INSERT INTO tk_item(id,shop,title,price,currency,kind,descr,media) VALUES ('sac','grace','Sac signature',12,'USD','Physique','Modèle de démonstration · aucune livraison réelle','sac.mp4'),('mode','grace','Look urbain',24,'USD','Physique','Collection de démonstration','0.jpg'),('style','grace','Guide du style',4500,'CDF','Digital','Exemple de guide numérique','2.jpg') ON CONFLICT DO NOTHING;
