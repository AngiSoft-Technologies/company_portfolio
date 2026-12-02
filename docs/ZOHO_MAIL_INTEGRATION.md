# Zoho Mail integration

> **🛠 OPERATIONAL** — Zoho Mail API and protocol integration reference.

This document describes the supported Zoho Mail paths in AngiSoft Admin and the prerequisites for enabling them. Provider secrets stay server-side in Vercel environment variables or the encrypted runtime configuration vault; never paste token/password values into tickets, logs, or source control.

## Integration paths

| Path | AngiSoft use | Authentication |
| --- | --- | --- |
| Zoho Mail REST API | Discover authorized personal mailboxes and organization groups; synchronize mail into the unified inbox; compose and send from connected accounts | Zoho OAuth 2.0 access/refresh token |
| IMAP over TLS | OAuth connectivity check; protocol message/folder synchronization is not implemented yet | Zoho SASL XOAUTH2 using the `ZOHOMAIL.PROTOCOL.IMAP` OAuth scope |
| POP3 over TLS | OAuth connectivity check; message retrieval is not implemented yet | Zoho SASL XOAUTH2 using the `ZOHOMAIL.PROTOCOL.POP` OAuth scope |
| SMTP over TLS | Existing transactional system email (`noreply`, support, updates, info) | Existing Zoho SMTP runtime configuration |

The Mail API remains the implemented unified-inbox path. IMAP and POP3 currently provide explicit protocol authentication checks only. POP3's server-side behavior and message retention settings can differ from IMAP, so the application must not delete messages as a side effect of checking or future syncing.

## OAuth and account setup

1. Configure the Zoho OAuth client and callback already used by AngiSoft. To enable protocol access, its authorization grant must include the Mail API scopes plus `ZOHOMAIL.PROTOCOL.IMAP` and `ZOHOMAIL.PROTOCOL.POP`. Zoho's XOAUTH2 protocol guide describes registering a Self-Client for these protocol scopes; verify that the current OAuth client type supports them before reauthorizing.
2. Reauthorize the Zoho connection after deploying a scope change. Existing refresh tokens do not gain newly requested scopes automatically.
3. Confirm IMAP and/or POP access is enabled for each mailbox in Zoho Mail Settings / Admin Console policy. Zoho may disable either protocol per user or organization.
4. Confirm the Zoho account and data-center-specific server settings in that account's Zoho Mail configuration. Default documented endpoints for domain mailboxes are `imappro.zoho.com:993` over TLS for IMAP; POP3 uses `pop.zoho.com:995` over TLS. Zoho documents account/DC-specific server variants; deployments must allow host overrides instead of assuming every tenant uses the US data center.
5. For organization groups/shared mailboxes, grant the connecting account the required delegated/shared-mailbox access. Group discovery succeeding does not by itself prove that IMAP/POP can authenticate as the group address.

Zoho's SASL XOAUTH2 payload is base64 of `user=<mailbox-address>^Aauth=Bearer <access-token>^A^A`, where `^A` is ASCII control-A. The authorization token must never be returned to the browser or logged.

## Runtime configuration

Settings include `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REDIRECT_URI`, `ZOHO_ACCOUNTS_BASE`, `ZOHO_MAIL_API_BASE`, `ZOHO_ORGANIZATION_ID`, `ZOHO_IMAP_HOST`, `ZOHO_IMAP_PORT`, `ZOHO_POP3_HOST`, and `ZOHO_POP3_PORT`. Defaults use the documented US domain-mailbox hosts and TLS ports; configure data-center-specific endpoints when the Zoho tenant requires them. Mailbox credentials are OAuth tokens stored encrypted under the provider connection; do not add mailbox passwords or app-specific passwords as a fallback.

## Operational status

- The Mail API/OAuth flow, mailbox discovery, unified inbox sync, and compose/send path are implemented in `backend/src/modules/communications/services/zohoMail.ts` and `routes/email.ts`.
- New OAuth grants request both protocol scopes. Existing grants must be reauthorized; token refresh does not add scopes to an old grant.
- The Email page has an explicit per-mailbox protocol check. It performs TLS XOAUTH2 challenge-response against IMAP and POP3 and reports each protocol independently; it does not list folders or messages, send, delete, or modify mail.
- The unified inbox continues to use the Zoho Mail REST API for message sync and sending. The protocol check is not an IMAP/POP message-import path; verify OAuth client support, protocol scopes, mailbox policy, and tenant data center before enabling protocol-based synchronization.
- IMAP folder/message synchronization and POP3 message retrieval remain outstanding implementation work. A successful protocol probe verifies OAuth authentication only. It does not prove that mailbox policy allows protocol access or that shared groups are delegated as a mailbox.

## Official Zoho references

- [Zoho Mail OAuth 2.0](https://www.zoho.com/mail/help/api/using-oauth-2.html)
- [Zoho SASL XOAUTH2 for IMAP/POP](https://www.zoho.com/mail/help/sasl-xoauth2-smtp-imap-pop-protocol-exchange.html)
- [Zoho IMAP and SMTP settings](https://www.zoho.com/mail/help/imap-access.html)
- [Zoho POP server settings](https://help.zoho.com/portal/en/kb/mail/access-from-external-mail-clients/articles/what-are-the-incoming-outgoing-server-settings-for-setting-up-zoho-as-pop-account)
