# Security

Please do not open a public issue for a security problem.

Report it privately with **[Report a vulnerability](https://github.com/mathysth/decroche/security/advisories/new)**. Say what is affected, how to reproduce it, and what someone could do with it. Test on your own instance, never on someone else's.

Fixes are made on the latest version only.

## What to know when you host it

- Put it behind HTTPS, and list its host name in `ALLOWED_HOSTS`.
- API keys and mailbox passwords are encrypted in the database. The encryption key is in `encryption.key`, in the data folder, unless you set `ENCRYPTION_KEY`. Backups do not contain it: keep a copy somewhere else, or you will have to type those secrets again after a restore on another server.
- A code module runs with the same access as the app. Install one only if you trust its author.
