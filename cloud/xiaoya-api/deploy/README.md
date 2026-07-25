# Debian/Ubuntu deployment

1. Create the locked service account and directories `/opt/xiaoya-api`, `/var/lib/xiaoya-api`, and
   `/etc/xiaoya-api/credentials`. Keep `/opt/xiaoya-api` and its `app` package root-owned and
   traversable by the service user (`0755` directories with `0644` source files); a root-only `0700`
   `app` directory makes Uvicorn report `Could not import module "app.main"`. Keep the credential
   directory root-owned with mode `0700`.
   Create the four named `.cred` files with `systemd-creds encrypt`; enter source values through a
   non-echoing prompt or standard input, never as command-line arguments. Do not put plaintext
   secret values in the unit, nginx files, shell history, or deployment logs. For a first install,
   run `python3 deploy/provision_credentials.py` as root. It securely prompts for the rotated upstream
   key and administrator password, generates separate conversation and device keyrings, binds the
   encrypted credentials to the server host key, and refuses to overwrite existing credentials.
2. Install Python 3.12, create `/opt/xiaoya-api/.venv`, and install the project. Preload
   `o200k_base` as the `xiaoya-api` user with
   `TIKTOKEN_CACHE_DIR=/var/lib/xiaoya-api/tiktoken-cache`; production must not depend on downloading
   the tokenizer during a request or service restart.
3. Copy `xiaoya-api.service` to `/etc/systemd/system/`, adjust paths if needed, then run
   `systemctl daemon-reload && systemctl enable --now xiaoya-api`.
4. The supplied nginx template targets `43.162.107.52`: public TLS is `8443`, application traffic is
   loopback-only on `127.0.0.1:18765`, and port 80 serves only the ACME challenge (all other paths 404).
   Install `xiaoya-proxy-params.conf` at `/etc/nginx/xiaoya-proxy-params.conf`; the TLS server adds
   no-store and browser security headers plus independent connection, registration, API, and login limits.
5. Install Certbot 5.4 or newer into an isolated `/opt/certbot` virtual environment; the Ubuntu 24.04
   apt package is too old for IP certificates. Start with `nginx-bootstrap.conf`, then validate ACME
   against staging in isolated staging directories using Certbot's `certonly`, `--staging`,
   `--preferred-profile shortlived`, `--webroot`, `--webroot-path /var/www/certbot`, and
   `--ip-address 43.162.107.52` options. Supply separate `--config-dir`,
   `--work-dir`, and `--logs-dir` paths for this staging run so its test lineage cannot replace the
   production lineage.
6. Repeat the same command without `--staging` and without the isolated staging directories to issue
   the production six-day IP certificate. Replace the bootstrap config with `nginx.conf`, run
   `nginx -t`, and reload nginx. The nginx Certbot plugin does not support this IP flow; keep webroot.
7. Install `xiaoya-certbot-renew.service`, `xiaoya-certbot-renew.timer`, and
   `certbot-renew-failure@.service`. Enable the timer and verify both a forced staging renewal in an
   isolated directory and the production timer status. Nginx reloads only after a successful renewal.
   Failures emit an `authpriv.err` entry and create `/var/lib/xiaoya-api/cert-renewal-failed`; a later
   successful renewal removes the marker, and the admin dashboard surfaces it as a persistent alert.
8. Install and enable `xiaoya-cleanup.timer` for independent daily retention cleanup.
9. Restrict firewall ingress to 80/8443. The application port remains bound to loopback.

Back up the SQLite database together with its WAL/SHM files using SQLite's online backup command, or
stop the service before copying. Back up the conversation encryption credential separately; encrypted
conversations cannot be recovered without it. This server has no TPM, so host-key encrypted credentials
protect against plaintext configuration disclosure but not an attacker who obtains both the encrypted
credential files and `/var/lib/systemd/credential.secret`. Store disaster-recovery copies under a
separate access boundary. Follow the versioned keyring grace-period procedure in the service README;
never remove a data key while a conversation row still references its key ID.
