# ADR 0030: Newsletter, marketing emails and owner-edited top banners

**Status:** accepted (2026-12-20) · Amends ADR 0018 (images in emails), ADR 0022 (Turnstile on footer pages), ADR 0028 (point 4) and ADR 0029 (the two open points on the banner and the newsletter).

## Context
The footer's Subscribe form stored nothing. The owner wants to email subscribers about special offers and new arrivals from the shop's existing Resend address (`EMAIL_FROM`), and to change the home page's big pictures without a developer.

## Decision: newsletter
1. **Double opt-in.** Signing up queues one confirmation email; the address joins the list only when its link is used. Nobody can sign up someone else, and the confirmation is the proof of consent (PDPA). The wording and its version are stored on the row. Sign-ups not confirmed in 7 days are deleted by the retention job.
2. **Own table, `newsletter_subscribers`.** `consents` belongs to customer accounts, and most subscribers have none.
3. **Links carry an HMAC (`AUTH_SECRET`), never the address,** and no token is stored. Confirmation links are bound to one request. Unsubscribe links don't expire. Changing `AUTH_SECRET` breaks links in emails already sent.
4. **Links open a page with a button.** Mail scanners open every link, so opening one changes nothing. Mail apps use `POST /api/newsletter/unsubscribe/[token]` (RFC 8058 one-click, which Gmail and Yahoo require of bulk senders). It has no same-origin check because mail servers call it; the signature is the guard.
5. **Unsubscribing covers the person, not the list.** It stops the newsletter and the account's marketing opt-in for that address, and turning the account's opt-in off stops the newsletter. Account deletion removes the address, and the data export includes it.
6. **Turnstile loads when someone uses the form.** Clicking into it asks the server for the site key (`newsletter.check`; prerendered pages can't carry the running server's key) and loads the widget, so other visitors download nothing extra. An early submit waits for the check. The server verifies it before any database work. Behind it: a hidden field, the edge limiter, and limits per IP (10 an hour), per address (3 a day) and for the whole shop (**30 a day**, because confirmation emails share Resend's quota with order emails and sign-in codes).
7. **The CSP of pages with the shop footer allows `challenges.cloudflare.com`** (script and frame). Checkout, admin and unknown paths don't. Someone who reaches the footer by in-app navigation from checkout keeps checkout's policy, so the form asks them to reload.

## Decision: campaigns
1. **Admin → Emails, owner only.** The owner picks special offers or new arrivals, edits the subject, heading, message, button and picture, sends a test to themselves, and confirms before it goes out. The button's link is fixed by the kind.
2. **Audience:** confirmed subscribers plus customers who opted in to marketing on their account, each address once. Checked again as each email is sent.
3. **One outbox row per recipient, sent by its own job** (`campaign-emails`, every 5 minutes, up to 25). The order-email job skips them, so a campaign can't delay order emails. The rows hold ids only.
4. **A daily limit** (`campaign_daily_limit`, default 50) keeps campaigns from using up the provider's allowance, which sign-in codes and order emails share. Quiet hours apply.
5. **A campaign email may show one picture** from the public bucket. It carries no identifier, so opens aren't tracked.

## Decision: top banners
1. **The setting `hero_banners`** holds up to 8 slides in order: a wide picture, an optional phone picture and a description (required, because the pictures contain words). Only verified catalogue images are accepted. With none, the built-in calendar banner shows.
2. **The frame has a fixed shape** (1200 × 628; 4:5 on phones) and pictures fill it, so slides of any size line up. Other shapes are cropped.
3. **Slides change by themselves every 6 seconds** (client's request; ADR 0028 had them still). A ring on the active dot shows the time left. Hover, keyboard focus and a pause button stop it, and it doesn't run for people who ask for less motion (WCAG 2.2.2).
4. **A 16% ink tint** lies over every slide, like the client's reference site (14–20%).

## Consequences
- Migration `0012` adds two tables. Run it before deploying: the Subscribe form, Admin → Emails, account export, account deletion and the retention job read them.
- `CATALOG_CACHE_VERSION` is 6, because the home content gained `banners`.
- A real rush of more than 30 sign-ups a day is turned away until the next day. Raise `SUBSCRIBE_LIMITS.all` with a bigger Resend plan.
- `TODO(client)`: the Resend plan. The free plan allows about 100 emails a day, all kinds together.
- `TODO(client)`: the lawyer should check the newsletter wording, and whether the privacy policy should mention the Subscribe form.
- `TODO(client)`: how long to keep the record of people who unsubscribed (kept for now as proof that we stopped).
