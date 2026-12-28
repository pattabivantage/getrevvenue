export const CURRENCIES = [
  ["INR", "Indian Rupee (₹)"], ["AED", "UAE Dirham"], ["USD", "US Dollar ($)"], ["GBP", "British Pound (£)"], ["EUR", "Euro (€)"],
  ["SGD", "Singapore Dollar"], ["MYR", "Malaysian Ringgit"], ["LKR", "Sri Lankan Rupee"], ["SAR", "Saudi Riyal"], ["AUD", "Australian Dollar"],
] as const;

export const LOCALES = [
  ["en-IN", "English (India)"], ["en-AE", "English (UAE)"], ["en-US", "English (US)"], ["en-GB", "English (UK)"],
  ["en-SG", "English (Singapore)"], ["ar-AE", "العربية (UAE)"], ["hi-IN", "हिन्दी (India)"], ["ta-IN", "தமிழ் (India)"],
] as const;

export const TIMEZONES = [
  "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Kuala_Lumpur", "Asia/Colombo", "Asia/Riyadh",
  "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC",
] as const;

export const TAX_PRESETS: { id: string; label: string; tax_label: string; components: { name: string; rate: number }[] }[] = [
  { id: "in-gst-18", label: "India GST 18% (CGST 9% + SGST 9%)", tax_label: "GST", components: [{ name: "CGST", rate: 9 }, { name: "SGST", rate: 9 }] },
  { id: "in-igst-18", label: "India IGST 18% (inter-state)", tax_label: "GST", components: [{ name: "IGST", rate: 18 }] },
  { id: "ae-vat-5", label: "UAE VAT 5%", tax_label: "VAT", components: [{ name: "VAT", rate: 5 }] },
  { id: "gb-vat-20", label: "UK VAT 20%", tax_label: "VAT", components: [{ name: "VAT", rate: 20 }] },
  { id: "sg-gst-9", label: "Singapore GST 9%", tax_label: "GST", components: [{ name: "GST", rate: 9 }] },
  { id: "none", label: "No tax", tax_label: "Tax", components: [] },
];

export const VENUE_TYPES = [
  ["marriage_hall", "Marriage hall"], ["wedding_venue", "Wedding venue"], ["convention_centre", "Convention centre"],
  ["banquet_hall", "Banquet hall"], ["function_hall", "Function hall"], ["party_hall", "Party hall"], ["event_space", "Event space"],
] as const;

export const EVENT_TYPES = ["Wedding", "Reception", "Engagement", "Birthday Party", "Corporate Conference", "Seemantham", "Anniversary", "Religious Function", "Exhibition", "Other"];
