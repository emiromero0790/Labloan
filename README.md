# LabLoan (SaaS) + Buzon de solicitudes (PaaS) en AWS

Practica integradora: un SaaS multi-organizacion para prestamo de equipo de laboratorio y una segunda aplicacion independiente en AWS Elastic Beanstalk.

## Estructura

    saas/    API Express + interfaz estatica (public/) + esquema (db/init/01-schema.sql)
    paas/    Aplicacion independiente para Elastic Beanstalk (server.js, package.json)
    infra/   Plantillas sin secretos: CloudFront, politica de S3, politicas IAM, userdata de EC2, inventario
    evidencias/  Resultados de pruebas (por ejemplo disponibilidad.csv)

## SaaS LabLoan

Dos organizaciones de prueba (Laboratorio de Redes y Laboratorio de Electronica) comparten la misma URL. La organizacion y el rol se obtienen en el servidor a partir de la tabla `memberships`; nunca del cliente.

### Roles

| Rol | Operaciones |
|---|---|
| admin | Gestiona miembros y roles de su organizacion y consulta sus registros. No crea equipos |
| capturista | Crea, modifica, presta y elimina equipos de su organizacion |
| lector | Solo consulta registros y su historial |

Otra organizacion responde 404; un rol sin permiso responde 403; sin sesion 401; entrada invalida 400.

### Modelo relacional (PostgreSQL)

Tablas: `organizations`, `users`, `memberships` (user_id, org_id, role), `equipment` (org_id, name, serial, status) y `loans` (equipment_id, borrower, loaned_at, returned_at). El esquema completo esta en `saas/db/init/01-schema.sql`. La aplicacion usa la cuenta `labloan_app` (opera datos, sin permiso para crear tablas); el esquema pertenece a `labloan_migrator` (en RDS, la cuenta maestra `labloan_admin` ejecuta el esquema). Las contrasenas `dev_*` de `01-schema.sql` son solo para la base local en Docker; en AWS las cuentas se crean con contrasenas propias que no se versionan.

### Modelo no relacional (DynamoDB)

Tabla `equipment_events`. Consulta que resuelve: historial de eventos de un equipo dentro de su organizacion.

- Clave de particion `pk`: `ORG#<org_id>#EQ#<equipment_id>` (construida en el servidor con la organizacion autorizada)
- Clave de orden `sk`: `TS#<timestamp ISO>`
- Politica IAM del rol de la EC2: solo `dynamodb:PutItem` y `dynamodb:Query` sobre esa tabla (`infra/iam/events-policy.template.json`)

### Ejecucion local

Requisitos: Node.js, Docker, cliente psql.

    cd saas
    docker compose up -d
    npm install
    # definir variables (ver abajo) y cargar datos de prueba
    node seed.js
    node src/server.js

Variables de entorno (no se versionan): `DATABASE_URL`, `DB_CA` (certificado CA de RDS, solo en AWS), `JWT_SECRET`, `SEED_PASSWORD`, `ORIGIN_VERIFY` (opcional en local), `DB_SSL`, `NODE_ENV`, `PORT`, y para DynamoDB `AWS_REGION`, `EVENTS_TABLE` y `DYNAMODB_ENDPOINT` (solo para una instancia local de DynamoDB).

Usuarios de prueba (`@labloan.test`): `admin.a`, `capt.a`, `lector.a`, `admin.b`, `capt.b`, `lector.b`. La contrasena se define con `SEED_PASSWORD`.

## Despliegue en AWS (us-east-2)

Orden reproducible. Los valores con `__ACCOUNT_ID__` se reemplazan en las plantillas de `infra/`.

1. **Red**: usar la VPC por defecto. Crear SG de la app (80 solo desde el prefix list de CloudFront `com.amazonaws.global.cloudfront.origin-facing`; 22 solo desde la IP autorizada) y SG de la base (5432 solo desde el SG de la app).
2. **RDS PostgreSQL**: instancia `db.t4g.micro`, privada, cifrada, grupo de parametros con `rds.force_ssl=1`. Ejecutar el esquema con la cuenta administradora y crear la cuenta de ejecucion sin permiso de creacion.
3. **DynamoDB**: tabla `equipment_events` (pk string, sk string), cifrada.
4. **IAM**: rol `labloan-ec2-role` (confianza en `infra/iam/trust-policy.json`) con la politica de `infra/iam/events-policy.template.json`, y su perfil de instancia.
5. **EC2** (Amazon Linux 2023): `infra/ec2-userdata.sh` instala Node, crea el usuario sin privilegios `labloan`, el servicio systemd y el archivo `/etc/labloan/labloan.env` (640 root:labloan). El codigo vive en `/opt/labloan/app` con propietario root (el servicio no puede escribirlo).
6. **S3**: bucket privado con bloqueo de acceso publico y cifrado; subir `saas/public/`.
7. **CloudFront**: `infra/cloudfront/distribution.template.json`. Origen S3 con OAC; origen EC2 (HTTP) para `/api/*` y `/health` con la cabecera secreta `X-Origin-Verify`. Aplicar `infra/s3/bucket-policy.template.json` al bucket.
8. **Pruebas**: ejecutar la matriz P01-P11 (ver informe). Disponibilidad: 30 comprobaciones de `/health` por CloudFront, resultados en `evidencias/disponibilidad.csv`.

La aplicacion rechaza (403) toda peticion sin la cabecera `X-Origin-Verify` cuando `ORIGIN_VERIFY` esta definida (`saas/src/originGuard.js`).

## Aplicacion PaaS (Elastic Beanstalk)

Aplicacion independiente: formulario con validacion estricta, `/health` y version visible. Versiones etiquetadas en Git: `v1` y `v2`.

    cd paas
    npm install
    node server.js            # local, puerto 3000 (PORT para cambiarlo)
    eb init labloan-paas --platform node.js --region us-east-2
    eb create labloan-paas-env --single --instance-type t3.micro
    eb deploy                 # publica la version del arbol de trabajo
    eb status

Restaurar una version anterior: `eb deploy --version <etiqueta>` (por ejemplo la version de v1). Comprobar con `/health`, que responde `{"status":"ok","version":"vX.Y.Z"}`.

## Limpieza

Tras la revision: deshabilitar y eliminar la distribucion de CloudFront y el OAC; vaciar y borrar los buckets (estaticos y el de Elastic Beanstalk); terminar el entorno y la aplicacion de Beanstalk; terminar la EC2; eliminar RDS (sin snapshot final) y snapshots manuales; borrar la tabla DynamoDB; eliminar roles, perfiles de instancia, grupos de seguridad y el par de claves; eliminar el usuario IAM del laboratorio y su clave; verificar el consumo en Billing.

## Seguridad

No se versionan secretos, llaves ni archivos `.env`. Los valores de `infra/*.template.json` son plantillas.