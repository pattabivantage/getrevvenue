// Sets a new password for a user on the hosted Getrevvenue Supabase project.
// Run in your own terminal:  node scripts/set-password.mjs 9840011111   (mobile number, or an email)
// The password is typed hidden and never printed or saved. Needs a Supabase login on this
// machine (the access token in %USERPROFILE%\.supabase\access-token).
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const PROJECT_REF = "rjnsvonbqzimyciwlpbn";
const who = (process.argv[2] ?? "").trim().toLowerCase();
// Same rules as normalizePhone() in src/lib/phone.ts.
function normalizePhone(raw) {
  let d = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) { /* international */ }
  else if (raw.startsWith("00")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
  else if (d.length === 10) d = "91" + d;
  if (d.length < 8 || d.length > 15 || d.startsWith("0")) return null;
  if (d.startsWith("91") && !/^91[6-9]\d{9}$/.test(d)) return null;
  return "+" + d;
}
const byEmail = who.includes("@");
const key = byEmail ? who : normalizePhone(who);
if (!key) {
  console.error("Usage: node scripts/set-password.mjs <mobile number>   e.g. 9840011111");
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (ch) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode?.(false); stdin.pause(); stdin.off("data", onData); stdout.write("\n"); resolve(value);
      } else if (ch === "\u0003") { stdout.write("\n"); process.exit(130); }
      else if (ch === "\u007f" || ch === "\b") { value = value.slice(0, -1); }
      else { value += ch; }
    };
    stdin.on("data", onData);
  });
}

const out = execSync(`npx supabase projects api-keys --project-ref ${PROJECT_REF} --output json`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const keys = JSON.parse(out.slice(out.search(/[\[{]/)));
const serviceKey = keys.find((k) => k.name === "service_role")?.api_key;
if (!serviceKey) { console.error("Could not read the project's service key. Is the Supabase login set up?"); process.exit(1); }
const admin = createClient(`https://${PROJECT_REF}.supabase.co`, serviceKey, { auth: { persistSession: false } });

const { data: profile } = await admin.from("users").select("id").eq(byEmail ? "email" : "phone", key).maybeSingle();
if (!profile) { console.error(`No account found for ${key}.`); process.exit(1); }

const pw = await askHidden("New password (at least 8 characters): ");
if (pw.length < 8) { console.error("Too short. Nothing was changed."); process.exit(1); }
const again = await askHidden("Type it again: ");
if (pw !== again) { console.error("The passwords didn't match. Nothing was changed."); process.exit(1); }

const { error } = await admin.auth.admin.updateUserById(profile.id, { password: pw });
if (error) { console.error("Failed:", error.message); process.exit(1); }
console.log(`Password updated for ${key}. Sign in at https://getrevvenue.vercel.app/login`);
