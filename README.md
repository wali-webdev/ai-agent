# WaliWebDev AI Outreach Agent

A consent-first AI agent for discovering business leads, qualifying fit, preparing personalized outreach, and tracking replies.

## Safety and messaging rules

- The agent may research public business information and prepare personalized drafts.
- Automated sending is disabled unless a contact has explicitly opted in to receive messages on that channel.
- WhatsApp sends must use an approved template and a valid opt-in record.
- Respect unsubscribe requests, provider policies, and rate limits.
- Never claim a website is missing unless the status has been verified; use `not_found_in_search` when uncertain.

## Stack

- eve (TypeScript agent runtime)
- Vercel AI Gateway
- Supabase (leads and outreach event storage)
- Gmail API and WhatsApp Business Platform integrations (credentials configured separately)

## Setup

1. Use Node.js 24+ (the scaffold currently pins Node 26).
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and configure the required values.
4. Run the SQL migration in `supabase/migrations/` in your Supabase project.
5. Run `npm run dev`.

No API keys or personal credentials belong in source control.
