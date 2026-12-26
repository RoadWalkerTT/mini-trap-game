# AGENTS.md

## Mandatory Privacy and Security Rules

Read and follow the global `PRIVACY-SECURITY.md` policy before modifying, committing, pushing, building, packaging, or deploying.

- Never commit, log, upload, or publish credentials, private email addresses, personal data, local account paths, private backups, or real customer fixtures. Use synthetic test data and approved public identities.
- Verify repository, remote, branch, and author/committer/tagger identities. Use each contributor's approved public identity, such as their own GitHub noreply address. Never impersonate or rewrite contributors without approval.
- Review staged changes and new commits. Scan reachable history, metadata, docs, assets, nested archives and final release/deployment artifacts as appropriate. A clean HEAD or zero findings is not proof of complete privacy. Sanitize diagnostic output before sharing.
- Store credentials in approved secret storage, never in frontend code or release binaries. Minimize personal data, isolate accounts, and test login/logout/account switching and stale async responses as applicable.
- Require passing privacy checks, tests, builds, and artifact verification before publishing. If a check fails or its scope cannot be verified, stop and report the blocker. Never bypass CI or weaken security protections.
- Never force-push, rewrite public history, move tags, replace published release files, delete data, enable production services, or contact third-party support without specific authorization. Prepare a reviewed plan first.
- If sensitive data is suspected, stop insecure publishing and notify the owner privately without reproducing it. Revoke/rotate exposed credentials as authorized. Verify old refs, caches, packages, deployments and external clones separately.
- State verified scope, limitations and outstanding risks. Report counts and states only; never expose private values or old commit IDs.
