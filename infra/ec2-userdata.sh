#!/bin/bash
set -euxo pipefail
exec > >(tee /var/log/labloan-userdata.log) 2>&1

dnf install -y nodejs22 nodejs22-npm || dnf install -y nodejs20 nodejs20-npm || dnf install -y nodejs npm
dnf install -y postgresql17 || dnf install -y postgresql16 || dnf install -y postgresql15

id labloan &>/dev/null || useradd --system --home-dir /opt/labloan --shell /sbin/nologin labloan
mkdir -p /opt/labloan/app /etc/labloan
curl -fsS -o /opt/labloan/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
chown -R root:root /opt/labloan
chmod -R a+rX /opt/labloan

cat > /etc/systemd/system/labloan.service <<'UNIT'
[Unit]
Description=LabLoan API
After=network.target

[Service]
User=labloan
Group=labloan
WorkingDirectory=/opt/labloan/app
EnvironmentFile=/etc/labloan/labloan.env
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable labloan