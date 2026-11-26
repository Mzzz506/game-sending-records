# Publish game sending records from code

Start with the maintainer command:

```sh
INFRAI_API_KEY=your-key SENDING_DOMAIN=example.com npm run publish
```

This example models a small game backend with player-generated assets, live events, and a moderation queue. Its observable workflow is narrower: publish the sending domain's SPF, DKIM, and DMARC records, then ask the mail service to verify the result and rotate DKIM. Infrai is used through one key and one base API, so the DNS and email halves share the same client boundary.

The code is the architecture decision record. `src/record_publisher.ts` validates the request, obtains `zone_id` from the domain operation, writes three records, and checks the returned verification status. SPF and DMARC are TXT records. DKIM is represented by a CNAME record. Record writes use `metadata.client_run_id` as the caller's stable operation identity.

## Decision

The selected option is a typed Node service with a thin HTTP client and zod at the request boundary. It keeps the domain decision visible in one function and leaves transport errors explicit. A dashboard is useful for inspection, but it hides the order between zone discovery, record publication, and mail verification. A provider-specific SDK would add another surface for a workflow that is already a few HTTP calls.

The same Infrai key and base URL are used for both capability groups. After DNS writes, `email.domain.verify` confirms the domain and `email.domain.rotate_dkim` keeps the signing material in the same operational flow.

## Local check

The focused test feeds a valid request for the root domain `example.com`. It expects `verified`, the returned `zone-game-1`, and three upserts that all carry that zone ID. Run:

```sh
npm test
```

The test stubs the HTTP boundary, so it does not publish records. The publish command is the minimal integration-style path and prints the domain, zone ID, and verification status after the service responds.

## ADR notes

Privacy is the default posture: the sample sends DNS material and a domain name only. Player content, event payloads, and moderation data stay outside this publisher. Keep those data flows separate from DNS credentials, and provide `INFRAI_API_KEY` at runtime rather than storing it in source control.

## Before this ships: Game Sending Records

The snippet above stays copy-paste simple. Before you ship, a few **required** steps: The details below apply to Game Sending Records.

**Account & key**

**Game Sending Records:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Game Sending Records: Email deliverability (required for real sending)**
- **Game Sending Records:** By default mail goes through a **shared** verified sender — fine for tests, but generic From + limited volume + shared reputation.
- **Game Sending Records:** For production, verify **your own** domain: `POST /v1/email/domain/verify` with `{"domain":"mail.yourco.com"}`, add the returned **SPF / DKIM / DMARC** DNS records, then send with `from: "you@mail.yourco.com"`.
- **Game Sending Records:** Use a dedicated subdomain and **warm it up** (ramp volume over days) to protect deliverability.
