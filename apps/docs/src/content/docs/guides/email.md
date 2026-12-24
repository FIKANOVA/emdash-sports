---
title: Connect email
description: Send sign-in links, invitations and match reminders from your club's site with your own Resend or Cloudflare account.
---

Your site works without email. Connect an email service when you want:

- sign-in links, invitations and account recovery by email;
- [Matchday](/plugins/matchday/) reminders and full-time results.

You use your own account, so the emails come from your club's domain and count towards your own allowance. Do this on your own site, never on the public demo.

| | Resend | Cloudflare |
|---|---|---|
| Included | 3,000 emails a month, at most 100 a day, on the free plan | 3,000 emails a month with Workers Paid |
| Set up in | The EmDash admin, with an API key | Two configuration files, with no key |
| Your domain | Can be with any DNS provider | Must use Cloudflare DNS |

Allowances were checked in December 2026. See [Resend's pricing](https://resend.com/pricing) and [Cloudflare's pricing](https://developers.cloudflare.com/email-service/platform/pricing/) for today's.

:::caution[Large lists]
Matchday does not retry an email that the service refuses. If you go over a daily limit, the remaining supporters miss that message. New Cloudflare accounts also start with a daily limit, which grows over time.

Cloudflare's service is for transactional email, not marketing or newsletters. Check its [terms](https://www.cloudflare.com/service-specific-terms-developer-platform/) before you use it for a large supporter list.
:::

## Resend

1. In Resend, [add and verify your domain](https://resend.com/docs/add-a-domain), then [create an API key](https://resend.com/docs/create-an-api-key).
2. EmDash encrypts the key before storing it, so the site needs an encryption key of its own. If you have not set one, generate it in your site's folder:

   ```sh
   pnpm exec emdash secrets generate
   ```

   Save the value somewhere safe, then paste it when this command asks:

   ```sh
   pnpm wrangler secret put EMDASH_ENCRYPTION_KEY
   ```

   Do not replace a key the site already has: secrets saved with the old one could no longer be read.
3. In the admin, open **Settings → Email**, choose **SMTP** and enter:

   | Field | Value |
   |---|---|
   | SMTP Host | `smtp.resend.com` |
   | Port | `465`, with TLS |
   | Username | `resend` |
   | Password | Your Resend API key |
   | Sender email | An address on the domain you verified, such as `club@example.com` |

4. Save, then use **Send Test Email**.

Any other SMTP service works the same way, with its own host, username and password. The exception is Cloudflare's own SMTP server, which a site running on Workers cannot reach. Use the steps below instead.

## Cloudflare

1. In the Cloudflare dashboard, open **Compute → Email Service → Email Sending**, choose **Onboard Domain** and pick your domain.
2. Add the binding to `wrangler.jsonc`:

   ```jsonc
   "send_email": [{ "name": "EMAIL" }],
   ```

3. In `club-config.mjs`, import the plugin and add it next to `sandboxRunner`:

   ```js
   import { cloudflareEmail } from "@emdash-cms/cloudflare/plugins";

   // inside emdash({ … })
   sandboxRunner: sandbox(),
   plugins: [
     cloudflareEmail({ from: { email: "club@example.com", name: "Example RFC" } }),
   ],
   ```

4. Deploy, then open **Settings → Email** and use **Send Test Email**.

## Match reminders

Email alone does not start reminders. Supporters also need a way to subscribe, and the club template does not include a sign-up form yet. [Running matchday](/guides/matchday/) covers what to add.
