BEGIN;
CREATE SCHEMA teka;
REVOKE ALL ON SCHEMA teka FROM PUBLIC;
CREATE TABLE teka.profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 issuer text NOT NULL CHECK(length(trim(issuer))>0),
 subject text NOT NULL CHECK(length(trim(subject))>0),
 display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 80),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(issuer,subject));
CREATE TABLE teka.stores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL REFERENCES teka.profiles,
 slug text UNIQUE NOT NULL CHECK(slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
 published boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX stores_owner ON teka.stores(owner_id);
CREATE TABLE teka.products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id uuid NOT NULL REFERENCES teka.stores,
 slug text NOT NULL CHECK(slug ~ '^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$'),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 150),description text NOT NULL DEFAULT '',
 kind text NOT NULL CHECK(kind IN ('physical','digital','course','service','subscription')),
 price numeric(14,2) NOT NULL CHECK(price>=0 AND price <> 'NaN'::numeric),currency text NOT NULL CHECK(currency IN ('CDF','USD')),
 published boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,slug));
CREATE FUNCTION teka.mine(i text,s text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT i=current_setting('teka.issuer',true) AND s=current_setting('teka.subject',true) $$;
ALTER TABLE teka.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE teka.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE teka.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_profile ON teka.profiles USING(teka.mine(issuer,subject));
CREATE POLICY own_stores ON teka.stores USING(owner_id IN (SELECT id FROM teka.profiles));
CREATE POLICY own_products ON teka.products USING(store_id IN (SELECT id FROM teka.stores));
COMMIT;
