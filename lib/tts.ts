import { createHash } from "node:crypto";
import "server-only";
import { ExternalAccountClient, GoogleAuth } from "google-auth-library";
import { getVercelOidcToken } from "@vercel/oidc";
import type { Provider } from "./types";

const ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";

let auth: GoogleAuth | null = null;
let adcUnavailable = false;

function credentials() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(json);
}

const SCOPES = ["https://www.googleapis.com/auth/cloud-platform"];

type TokenSource = { getAccessToken(): Promise<{ token?: string | null } | string | null | undefined> };
let vercelClient: TokenSource | null = null;

/** Keyless sign-in on Vercel: Vercel's OIDC token is swapped for Google credentials. */
function vercelFederation(): TokenSource | null {
  const number = process.env.GCP_PROJECT_NUMBER;
  const pool = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID;
  const provider = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID;
  const email = process.env.GCP_SERVICE_ACCOUNT_EMAIL;
  if (!number || !pool || !provider || !email) return null;
  vercelClient ??= ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: `//iam.googleapis.com/projects/${number}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${email}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
  }) as TokenSource | null;
  return vercelClient;
}

const tokenOf = (t: { token?: string | null } | string | null | undefined) =>
  (typeof t === "string" ? t : t?.token) ?? null;

/**
 * Access token, in this order:
 * 1. a service account key in GOOGLE_SERVICE_ACCOUNT_JSON
 * 2. Vercel OIDC federation (GCP_* variables, no key needed)
 * 3. Application Default Credentials (locally: `gcloud auth application-default login`)
 */
async function bearer(): Promise<string | null> {
  const creds = credentials();
  if (creds) {
    auth ??= new GoogleAuth({ credentials: creds, scopes: SCOPES });
    return (await auth.getAccessToken()) ?? null;
  }
  const federated = vercelFederation();
  if (federated) {
    try {
      return tokenOf(await federated.getAccessToken());
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      throw new Error(`Couldn’t sign in to Google: ${text.split(/ Enable it by visiting| If you enabled/)[0]}`);
    }
  }
  if (adcUnavailable) return null;
  try {
    auth ??= new GoogleAuth({ scopes: SCOPES });
    return (await auth.getAccessToken()) ?? null;
  } catch {
    adcUnavailable = true;
    auth = null;
    return null;
  }
}

function projectId(): string | undefined {
  return process.env.GOOGLE_PROJECT_ID || credentials()?.project_id;
}

export type SynthInput = {
  provider: Provider;
  voice: string;
  text: string;
  style?: string;
};

/** The name a paragraph's audio is stored under, from everything that changes how it sounds. */
export function audioKey(provider: Provider, voice: string, style: string, text: string) {
  return createHash("sha256")
    .update([provider, modelFor(provider), voice, style, text].join("␟"))
    .digest("hex")
    .slice(0, 24);
}

export function modelFor(provider: Provider) {
  return provider === "gemini"
    ? process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-tts"
    : provider === "elevenlabs"
      ? process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2"
      : "chirp3-hd";
}

/** How to call a Google API: a bearer token with the project, or the API key as a fallback. */
export async function googleRequest(): Promise<{ headers: Record<string, string>; query: string } | null> {
  const token = await bearer();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) {
    headers.authorization = `Bearer ${token}`;
    const project = projectId();
    if (project) headers["x-goog-user-project"] = project;
    return { headers, query: "" };
  }
  const apiKey = process.env.GOOGLE_API_KEY;
  return apiKey ? { headers, query: `?key=${encodeURIComponent(apiKey)}` } : null;
}

/** Returns MP3 bytes. */
export async function synthesize({ provider, voice, text, style }: SynthInput): Promise<Buffer> {
  const language = process.env.TTS_LANGUAGE || "en-GB";
  const token = await bearer();
  const apiKey = process.env.GOOGLE_API_KEY;

  if (!token && !(provider === "chirp" && apiKey)) {
    throw new Error(
      provider === "gemini"
        ? "No Google sign-in found. Run `gcloud auth application-default login`, or set GOOGLE_SERVICE_ACCOUNT_JSON."
        : "No Google sign-in found. Run `gcloud auth application-default login`, or set GOOGLE_API_KEY.",
    );
  }

  const body =
    provider === "gemini"
      ? {
          input: { prompt: style || undefined, text },
          voice: { languageCode: language, name: voice, modelName: modelFor("gemini") },
          audioConfig: { audioEncoding: "MP3" },
        }
      : {
          input: { text },
          voice: { languageCode: language, name: `${language}-Chirp3-HD-${voice}` },
          audioConfig: { audioEncoding: "MP3" },
        };

  const headers: Record<string, string> = { "content-type": "application/json" };
  let url = ENDPOINT;
  if (token) {
    headers.authorization = `Bearer ${token}`;
    const project = projectId();
    if (project) headers["x-goog-user-project"] = project;
  } else {
    url += `?key=${encodeURIComponent(apiKey!)}`;
  }

  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  if (!res.ok) {
    const detail = await res.text();
    let message = detail.slice(0, 300);
    try {
      message = (JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? message;
    } catch {}
    throw new Error(`Google voice error ${res.status}: ${message.split(/ Enable it by visiting| If you enabled/)[0]}`);
  }
  const json = (await res.json()) as { audioContent?: string };
  if (!json.audioContent) throw new Error("Google TTS returned no audio");
  return Buffer.from(json.audioContent, "base64");
}
