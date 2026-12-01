-- Roles: SOLO para desarrollo local. En AWS se usaran otras contrasenas.
CREATE ROLE labloan_migrator LOGIN PASSWORD 'dev_migrator_pw';
CREATE ROLE labloan_app LOGIN PASSWORD 'dev_app_pw';

ALTER SCHEMA public OWNER TO labloan_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO labloan_app;

ALTER DEFAULT PRIVILEGES FOR ROLE labloan_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO labloan_app;
ALTER DEFAULT PRIVILEGES FOR ROLE labloan_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO labloan_app;

SET ROLE labloan_migrator;

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin','capturista','lector')),
  PRIMARY KEY (user_id, org_id)
);

CREATE TABLE equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL,
  serial text NOT NULL,
  status text NOT NULL DEFAULT 'disponible'
    CHECK (status IN ('disponible','prestado','baja')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, serial),
  UNIQUE (id, org_id)
);

CREATE TABLE loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  borrower text NOT NULL,
  loaned_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  -- un prestamo solo puede apuntar a un equipo de SU MISMA organizacion
  FOREIGN KEY (equipment_id, org_id) REFERENCES equipment(id, org_id)
);
