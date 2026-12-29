import { defineTool } from "eve/tools";
import { z } from "zod";

const schema = z.object({
  businessName: z.string().min(2).max(160),
  category: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  websiteUrl: z.string().url().optional(),
  websiteStatus: z.enum(["has_website", "not_found_in_search", "needs_review"]),
  email: z.string().email().optional(),
  phone: z.string().max(40).optional(),
  sourceUrl: z.string().url().optional(),
  notes: z.string().max(1200).optional(),
  emailOptIn: z.boolean().default(false),
  whatsappOptIn: z.boolean().default(false),
  consentSource: z.string().max(300).optional()
});

export default defineTool({
  description: "Save a researched business lead in Supabase. Only record opt-in when the contact explicitly gave permission; public contact details are not consent.",
  inputSchema: schema,
  async execute(input) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return { saved: false, error: "Supabase is not configured." };
    const payload = {
      business_name: input.businessName,
      category: input.category ?? null,
      country: input.country ?? null,
      website_url: input.websiteUrl ?? null,
      website_status: input.websiteStatus,
      email: input.email ?? null,
      phone: input.phone ?? null,
      source_url: input.sourceUrl ?? null,
      notes: input.notes ?? null,
      email_opt_in: input.emailOptIn,
      whatsapp_opt_in: input.whatsappOptIn,
      consent_source: input.consentSource ?? null,
      do_not_contact: false
    };
    const baseUrl = url.endsWith("/") ? url.slice(0, -1) : url;
    const response = await fetch(baseUrl + "/rest/v1/leads", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(payload)
    });
    if (!response.ok) return { saved: false, status: response.status, error: await response.text() };
    const rows = await response.json() as Array<{id:string; business_name:string}>;
    return { saved: true, lead: rows[0] ?? null };
  }
});