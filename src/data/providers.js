// Developer-platform templates for the API Keys section. Pure data — no network, no secrets.
//
// Each template pre-fills the add form: provider name, credential type, logo, the provider's own token-management page
// and (optionally) its documentation. `logo` is a key of PROVIDER_LOGOS (src/data/provider-logos.js) or of BRAND_SVG.
// `pattern` is only used for a *non-blocking* hint ("this doesn't look like a GitHub token") and is never sent anywhere.
//
// URL policy: https only, provider-owned hosts only, no query strings, no ids. The dashboard pages are behind each
// provider's login, so they are maintained by hand from the providers' own documentation — if a provider moves its
// page the template can be corrected here without touching any stored record (records store their own copy).

export const PROVIDER_GROUPS = ["AI", "Code & Git", "Cloud & hosting", "Payments & messaging", "Developer tools"];

/** @type {{id:string,name:string,group:string,credentialType:string,tokenName?:string,dashboardUrl:string,docsUrl?:string,logo:string,aliases?:string[],pattern?:string,patternHint?:string,note?:string}[]} */
export const API_PROVIDERS = [
  // ---------- AI
  { id: "openai", name: "OpenAI", group: "AI", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://platform.openai.com/api-keys", docsUrl: "https://platform.openai.com/docs/api-reference/authentication",
    logo: "openai", aliases: ["openai api", "openai platform"], pattern: "^sk-", patternHint: "sk-",
    note: "For OpenAI API (platform) keys only. Your ChatGPT login password is a different thing — save that under Passwords as “ChatGPT”." },
  { id: "gemini", name: "Google Gemini", group: "AI", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://aistudio.google.com/apikey", docsUrl: "https://ai.google.dev/gemini-api/docs/api-key",
    logo: "googlegemini", aliases: ["gemini", "google ai", "google ai studio"], pattern: "^AIza", patternHint: "AIza" },
  { id: "anthropic", name: "Anthropic", group: "AI", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://platform.claude.com/keys/api-keys", docsUrl: "https://platform.claude.com/docs/en/get-api-key",
    logo: "anthropic", aliases: ["claude api", "claude"], pattern: "^sk-ant-", patternHint: "sk-ant-" },
  { id: "huggingface", name: "Hugging Face", group: "AI", credentialType: "access_token", tokenName: "Access token",
    dashboardUrl: "https://huggingface.co/settings/tokens", docsUrl: "https://huggingface.co/docs/hub/security-tokens",
    logo: "huggingface", aliases: ["hf", "huggingface"], pattern: "^hf_", patternHint: "hf_" },
  { id: "replicate", name: "Replicate", group: "AI", credentialType: "api_key", tokenName: "API token",
    dashboardUrl: "https://replicate.com/account/api-tokens", docsUrl: "https://replicate.com/docs/topics/security/api-tokens",
    logo: "replicate", pattern: "^r8_", patternHint: "r8_" },

  // ---------- Code & Git
  { id: "github", name: "GitHub", group: "Code & Git", credentialType: "pat", tokenName: "Personal access token",
    dashboardUrl: "https://github.com/settings/tokens",
    docsUrl: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens",
    logo: "github", aliases: ["github.com"], pattern: "^(ghp_|github_pat_|gho_|ghu_|ghs_|ghr_)", patternHint: "ghp_ or github_pat_" },
  { id: "gitlab", name: "GitLab", group: "Code & Git", credentialType: "pat", tokenName: "Personal access token",
    dashboardUrl: "https://gitlab.com/-/user_settings/personal_access_tokens", docsUrl: "https://docs.gitlab.com/user/profile/personal_access_tokens/",
    logo: "gitlab", aliases: ["gitlab.com"], pattern: "^glpat-", patternHint: "glpat-" },

  // ---------- Cloud & hosting
  { id: "cloudflare", name: "Cloudflare", group: "Cloud & hosting", credentialType: "api_key", tokenName: "API token",
    dashboardUrl: "https://dash.cloudflare.com/profile/api-tokens", docsUrl: "https://developers.cloudflare.com/fundamentals/api/get-started/create-token/",
    logo: "cloudflare", aliases: ["cloudflare workers"] },
  { id: "supabase", name: "Supabase", group: "Cloud & hosting", credentialType: "access_token", tokenName: "Access token",
    dashboardUrl: "https://supabase.com/dashboard/account/tokens", docsUrl: "https://supabase.com/docs/reference/api/introduction",
    logo: "supabase", pattern: "^sbp_", patternHint: "sbp_" },
  { id: "firebase", name: "Firebase", group: "Cloud & hosting", credentialType: "other", tokenName: "Service account key / API key",
    dashboardUrl: "https://console.firebase.google.com/", docsUrl: "https://firebase.google.com/docs/admin/setup",
    logo: "firebase", aliases: ["firebase admin"] },
  { id: "vercel", name: "Vercel", group: "Cloud & hosting", credentialType: "access_token", tokenName: "Access token",
    dashboardUrl: "https://vercel.com/account/tokens", docsUrl: "https://vercel.com/docs/rest-api/reference/welcome",
    logo: "vercel" },
  { id: "netlify", name: "Netlify", group: "Cloud & hosting", credentialType: "pat", tokenName: "Personal access token",
    dashboardUrl: "https://app.netlify.com/user/applications#personal-access-tokens", docsUrl: "https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api/",
    logo: "netlify" },
  { id: "render", name: "Render", group: "Cloud & hosting", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://dashboard.render.com/u/settings#api-keys", docsUrl: "https://render.com/docs/api",
    logo: "render", pattern: "^rnd_", patternHint: "rnd_" },
  { id: "aws", name: "Amazon Web Services", group: "Cloud & hosting", credentialType: "api_key", tokenName: "Access key",
    dashboardUrl: "https://console.aws.amazon.com/iam/home#/security_credentials",
    docsUrl: "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html",
    logo: "amazonwebservices", aliases: ["aws", "amazon aws"] },
  { id: "digitalocean", name: "DigitalOcean", group: "Cloud & hosting", credentialType: "pat", tokenName: "Personal access token",
    dashboardUrl: "https://cloud.digitalocean.com/account/api/tokens", docsUrl: "https://docs.digitalocean.com/reference/api/create-personal-access-token/",
    logo: "digitalocean", pattern: "^dop_v1_", patternHint: "dop_v1_" },
  { id: "heroku", name: "Heroku", group: "Cloud & hosting", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://dashboard.heroku.com/account", docsUrl: "https://devcenter.heroku.com/articles/platform-api-quickstart",
    logo: "heroku" },

  // ---------- Payments & messaging
  { id: "stripe", name: "Stripe", group: "Payments & messaging", credentialType: "api_key", tokenName: "Secret key",
    dashboardUrl: "https://dashboard.stripe.com/apikeys", docsUrl: "https://docs.stripe.com/keys",
    logo: "stripe", pattern: "^(sk|rk|pk)_(live|test)_", patternHint: "sk_live_ / sk_test_" },
  { id: "twilio", name: "Twilio", group: "Payments & messaging", credentialType: "api_key", tokenName: "API key secret",
    dashboardUrl: "https://console.twilio.com/us1/account/keys-credentials/api-keys", docsUrl: "https://www.twilio.com/docs/iam/api-keys",
    logo: "twilio" },
  { id: "sendgrid", name: "SendGrid", group: "Payments & messaging", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://app.sendgrid.com/settings/api_keys", docsUrl: "https://www.twilio.com/docs/sendgrid/ui/account-and-settings/api-keys",
    logo: "sendgrid", pattern: "^SG\\.", patternHint: "SG." },
  { id: "resend", name: "Resend", group: "Payments & messaging", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://resend.com/api-keys", docsUrl: "https://resend.com/docs/dashboard/api-keys/introduction",
    logo: "resend", pattern: "^re_", patternHint: "re_" },
  { id: "discord", name: "Discord", group: "Payments & messaging", credentialType: "access_token", tokenName: "Bot token",
    dashboardUrl: "https://discord.com/developers/applications", docsUrl: "https://discord.com/developers/docs/intro",
    logo: "discord", aliases: ["discord bot"] },
  { id: "slack", name: "Slack", group: "Payments & messaging", credentialType: "access_token", tokenName: "Bot / user token",
    dashboardUrl: "https://api.slack.com/apps", docsUrl: "https://api.slack.com/authentication/token-types",
    logo: "slack", pattern: "^xox[a-z]-", patternHint: "xoxb- / xoxp-" },
  { id: "telegram", name: "Telegram", group: "Payments & messaging", credentialType: "access_token", tokenName: "Bot token",
    dashboardUrl: "https://t.me/BotFather", docsUrl: "https://core.telegram.org/bots/features#botfather",
    logo: "telegram", aliases: ["telegram bot", "botfather"], pattern: "^\\d{6,}:[A-Za-z0-9_-]{30,}$", patternHint: "123456789:AA…" },

  // ---------- Developer tools
  { id: "docker", name: "Docker Hub", group: "Developer tools", credentialType: "pat", tokenName: "Personal access token",
    dashboardUrl: "https://app.docker.com/settings/personal-access-tokens", docsUrl: "https://docs.docker.com/security/for-developers/access-tokens/",
    logo: "docker", aliases: ["docker"], pattern: "^dckr_pat_", patternHint: "dckr_pat_" },
  { id: "sentry", name: "Sentry", group: "Developer tools", credentialType: "access_token", tokenName: "Auth token",
    dashboardUrl: "https://sentry.io/settings/account/api/auth-tokens/", docsUrl: "https://docs.sentry.io/account/auth-tokens/",
    logo: "sentry" },
  { id: "mapbox", name: "Mapbox", group: "Developer tools", credentialType: "access_token", tokenName: "Access token",
    dashboardUrl: "https://account.mapbox.com/access-tokens/", docsUrl: "https://docs.mapbox.com/help/dive-deeper/access-tokens/",
    logo: "mapbox", pattern: "^(sk|pk)\\.", patternHint: "sk. / pk." },
  { id: "notion", name: "Notion", group: "Developer tools", credentialType: "access_token", tokenName: "Integration token",
    dashboardUrl: "https://www.notion.so/profile/integrations", docsUrl: "https://developers.notion.com/docs/authorization",
    logo: "notion", pattern: "^(ntn_|secret_)", patternHint: "ntn_" },
  { id: "linear", name: "Linear", group: "Developer tools", credentialType: "api_key", tokenName: "Personal API key",
    dashboardUrl: "https://linear.app/settings/account/security", docsUrl: "https://linear.app/developers/oauth-2-0-authentication",
    logo: "linear", pattern: "^lin_api_", patternHint: "lin_api_" },
  { id: "postman", name: "Postman", group: "Developer tools", credentialType: "api_key", tokenName: "API key",
    dashboardUrl: "https://go.postman.co/settings/me/api-keys", docsUrl: "https://learning.postman.com/docs/developer/postman-api/authentication/",
    logo: "postman", pattern: "^PMAK-", patternHint: "PMAK-" }
];

const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const byKey = new Map();
for (const p of API_PROVIDERS) {
  byKey.set(p.id, p);
  byKey.set(norm(p.name), p);
  for (const a of p.aliases || []) byKey.set(norm(a), p);
}

/** Finds a template by id, display name or alias (case-insensitive). */
export function findProvider(nameOrId) {
  return byKey.get(norm(nameOrId)) || null;
}

/**
 * Soft check of a pasted secret against the provider's usual prefix. Returns a short warning or "".
 * The message never contains any part of the secret.
 */
export function secretShapeWarning(provider, secret) {
  const p = typeof provider === "string" ? findProvider(provider) : provider;
  const s = String(secret || "").trim();
  if (!p?.pattern || !s) return "";
  try {
    if (new RegExp(p.pattern).test(s)) return "";
  } catch { return ""; }
  return `This doesn’t look like a typical ${p.name} ${p.tokenName?.toLowerCase() || "credential"}${p.patternHint ? ` (they usually start with ${p.patternHint})` : ""}. You can still save it.`;
}

/** Template list grouped for the picker, in PROVIDER_GROUPS order. */
export function providersByGroup() {
  return PROVIDER_GROUPS.map((g) => ({ group: g, items: API_PROVIDERS.filter((p) => p.group === g) })).filter((x) => x.items.length);
}
