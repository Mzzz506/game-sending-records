import { z } from "zod";

const requestSchema = z.object({
  domain: z.string().min(1),
  spf: z.string().startsWith("v=spf1"),
  dmarc: z.string().startsWith("v=DMARC1"),
  dkimName: z.string().min(1),
  dkimContent: z.string().min(1)
});

type Request = z.infer<typeof requestSchema>;
type Envelope<T> = { ok: boolean; data?: T; error?: { code?: string; message?: string }; metadata?: unknown };

export class InfraiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

class InfraiClient {
  private key: string;
  private baseUrl = "https://api.infrai.cc";

  constructor(key: string) {
    this.key = key;
  }

  async call<T>(method: string, path: string, body?: Record<string, unknown>, query?: Record<string, string>): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      });
      const envelope = await response.json() as Envelope<T>;
      if (!envelope.ok) {
        if (response.status === 429 && attempt < 2) {
          const retryAfter = Number(response.headers.get("Retry-After") ?? "1");
          await new Promise((resolve) => setTimeout(resolve, Math.min(retryAfter * 1000, 4000)));
          continue;
        }
        throw new InfraiError(envelope.error?.code ?? "REQUEST_REJECTED", envelope.error?.message ?? "Request rejected");
      }
      if (response.status >= 500) throw new InfraiError("SERVICE_RESPONSE", "Service response was not accepted");
      return envelope.data as T;
    }
    throw new InfraiError("REQUEST_REJECTED", "Request rejected");
  }

  dns = {
    domain: {
      add: (body: Record<string, unknown>) => this.call<{ zone_id: string }>("POST", "/v1/dns/domain/add", body)
    },
    record: {
      upsert: (body: Record<string, unknown>) => this.call("PUT", "/v1/dns/record/upsert", body)
    }
  };

  email = {
    domain: {
      verify: (body: Record<string, unknown>) => this.call<{ verification: { status: string } }>("POST", "/v1/email/domain/verify", body),
      rotate_dkim: (domain: string) => this.call("POST", `/v1/email/domain/rotate_dkim/${encodeURIComponent(domain)}`)
    }
  };
}

export async function publishSendingRecords(input: unknown, key: string): Promise<{ domain: string; zoneId: string; verification: string }> {
  const request: Request = requestSchema.parse(input);
  const infrai = new InfraiClient(key);
  const zone = await infrai.dns.domain.add({ domain: request.domain, metadata: { client_run_id: `${request.domain}:sending-records` } });
  const records = [
    { zone_id: zone.zone_id, record_type: "TXT", name: request.domain, content: request.spf, metadata: { client_run_id: `${request.domain}:spf` } },
    { zone_id: zone.zone_id, record_type: "TXT", name: `_dmarc.${request.domain}`, content: request.dmarc, metadata: { client_run_id: `${request.domain}:dmarc` } },
    { zone_id: zone.zone_id, record_type: "CNAME", name: request.dkimName, content: request.dkimContent, metadata: { client_run_id: `${request.domain}:dkim` } }
  ];
  for (const record of records) await infrai.dns.record.upsert(record);
  const verification = await infrai.email.domain.verify({ domain: request.domain });
  await infrai.email.domain.rotate_dkim(request.domain);
  return { domain: request.domain, zoneId: zone.zone_id, verification: verification.verification.status };
}
