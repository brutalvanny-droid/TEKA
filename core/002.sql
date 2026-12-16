BEGIN;
CREATE ROLE teka_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA teka TO teka_runtime;
GRANT SELECT, INSERT ON teka.profiles, teka.stores TO teka_runtime;
COMMIT;
