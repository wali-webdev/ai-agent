import { defineTool } from "eve/tools";
import { z } from "zod";

const schema = z.object({
  leadId: z.string().uuid(),
  channel: z.enum(["email", "whatsapp"]),
  subject: z.string().max(180).optional(),
  message: z.string().min(10).max(1800),
  whatsappTemplateName: z.string().regex(/^[a-zA-Z0-9_]+$/).optional()
});

type Lead = {
  id: string;
  business_name: string;
  email: string | null;
  phone: string | null;
  email_opt_in: boolean;
  whatsapp_opt_in: boolean;
  do_not_contact: boolean;
};

async function db(path: string, init: RequestInit = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured.");
  return fetch(url.replace(/\/$/, "") + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(init.headers ?? {})
    }
  });
}

function base64Url(value: string) {
  return Buffer.from(value, "utf8").toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export default defineTool({
  description: "Send one outreach message only when the lead has explicit opt-in for the selected channel. Enforces a daily cap of 10 messages. WhatsApp requires an approved template.",
  inputSchema: schema,
  async execute(input) {
    try {
      const leadResponse = await db(
        "leads?id=eq." + encodeURIComponent(input.leadId) +
        "&select=id,business_name,email,phone,email_opt_in,whatsapp_opt_in,do_not_contact"
      );
      if (!leadResponse.ok) throw new Error(await leadResponse.text());
      const leads = await leadResponse.json() as Lead[];
      const lead = leads[0];
      if (!lead) return { sent: false, reason: "Lead not found." };
      if (lead.do_not_contact) return { sent: false, reason: "Lead is marked do-not-contact." };

      const permitted = input.channel === "email" ? lead.email_opt_in : lead.whatsapp_opt_in;
      if (!permitted) return { sent: false, reason: "No explicit opt-in is recorded for this channel. No message was sent." };

      const start = new Date();
      start.setUTCHours(0, 0, 0, 0);
      const countResponse = await db(
        "outreach_events?created_at=gte." + encodeURIComponent(start.toISOString()) +
        "&channel=eq." + input.channel + "&status=eq.sent&select=id",
        { headers: { Prefer: "count=exact" } }
      );
      if (!countResponse.ok) throw new Error(await countResponse.text());
      const range = countResponse.headers.get("content-range") ?? "*/0";
      const sentToday = Number(range.split("/")[1] ?? 0);
      if (sentToday >= 10) return { sent: false, reason: "Daily limit reached (10 messages)." };

      let providerMessageId = "";
      if (input.channel === "email") {
        const accessToken = process.env.GMAIL_ACCESS_TOKEN;
        const from = process.env.OUTREACH_FROM_EMAIL;
        if (!accessToken || !from) return { sent: false, reason: "Gmail API credentials are not configured." };
        if (!lead.email) return { sent: false, reason: "Lead has no email address." };
        const subject = input.subject ?? "A website idea for " + lead.business_name;
        const raw = [
          "To: " + lead.email,
          "From: " + from,
          "Subject: =?UTF-8?B?" + Buffer.from(subject).toString("base64") + "?=",
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "",
          input.message
        ].join("\r\n");
        const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({ raw: base64Url(raw) })
        });
        if (!response.ok) throw new Error("Gmail API " + response.status + ": " + await response.text());
        const result = await response.json() as { id?: string };
        providerMessageId = result.id ?? "";
      } else {
        const token = process.env.META_WHATSAPP_ACCESS_TOKEN;
        const phoneId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
        const version = process.env.META_GRAPH_API_VERSION;
        if (!token || !phoneId || !version) return { sent: false, reason: "WhatsApp Business Platform credentials are not configured." };
        if (!lead.phone) return { sent: false, reason: "Lead has no phone number." };
        if (!input.whatsappTemplateName) return { sent: false, reason: "An approved WhatsApp template name is required." };

        const response = await fetch("https://graph.facebook.com/" + version + "/" + phoneId + "/messages", {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: lead.phone.replace(/\D/g, ""),
            type: "template",
            template: {
              name: input.whatsappTemplateName,
              language: { code: "en" },
              components: [{ type: "body", parameters: [{ type: "text", text: input.message }] }]
            }
          })
        });
        if (!response.ok) throw new Error("WhatsApp API " + response.status + ": " + await response.text());
        const result = await response.json() as { messages?: Array<{ id?: string }> };
        providerMessageId = result.messages?.[0]?.id ?? "";
      }

      const logResponse = await db("outreach_events", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          lead_id: lead.id,
          channel: input.channel,
          status: "sent",
          provider_message_id: providerMessageId || null
        })
      });
      if (!logResponse.ok) throw new Error("Message sent but logging failed: " + await logResponse.text());
      return { sent: true, channel: input.channel, business: lead.business_name, providerMessageId };
    } catch (error) {
      return { sent: false, reason: error instanceof Error ? error.message : "Unknown send error." };
    }
  }
});