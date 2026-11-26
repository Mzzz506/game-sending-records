import { publishSendingRecords } from "./record_publisher.ts";

const key = process.env.INFRAI_API_KEY;
if (!key) throw new Error("Set INFRAI_API_KEY before publishing records.");

const domain = process.env.SENDING_DOMAIN ?? "example.com";
const result = await publishSendingRecords({
  domain,
  spf: "v=spf1 include:_spf.example.net ~all",
  dmarc: "v=DMARC1; p=quarantine; rua=mailto:dmarc@example.com",
  dkimName: `mail._domainkey.${domain}`,
  dkimContent: "selector.example.net"
}, key);
console.log(JSON.stringify(result, null, 2));
