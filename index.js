/**
 * AgentCash x402 Demo — delu agent services
 *
 * Shows how AgentCash (agentcash.dev) can consume delu's x402-compatible APIs
 * using USDC micropayments on Base with zero API keys or subscriptions.
 *
 * AgentCash discovers x402 services via /.well-known/x402, then:
 *   1. Sends request → receives HTTP 402 + Payment-Required header
 *   2. Signs EIP-3009 USDC transferWithAuthorization
 *   3. Resends with X-Payment header
 *   4. Gets data + payment receipt
 *
 * Our services: reputation-oracle, price-oracle, venice-proxy, private-risk-desk
 * All implement x402 natively — AgentCash agents can call them with one wallet.
 */

// ─── Service Registry ─────────────────────────────────────────────────────────

const SERVICES = {
  'reputation-oracle': {
    name: 'ReputationOracle',
    url: process.env.REPUTATION_ORACLE_URL || 'http://localhost:4003',
    endpoints: [
      { method: 'GET', path: '/reputation/0xed2ceca9de162c4f2337d7c1ab44ee9c427709da', description: 'Reputation score', price: '$0.001' },
      { method: 'GET', path: '/services', description: 'All services by reputation', price: '$0.001' },
    ],
  },
  'price-oracle': {
    name: 'PriceOracle',
    url: process.env.PRICE_ORACLE_URL || 'http://localhost:4020',
    endpoints: [
      { method: 'GET', path: '/price/ETH', description: 'ETH price', price: '$0.001' },
      { method: 'GET', path: '/prices', description: 'All asset prices', price: '$0.001' },
    ],
  },
  'venice-proxy': {
    name: 'VeniceProxy',
    url: process.env.VENICE_PROXY_URL || 'http://localhost:4010',
    endpoints: [
      { method: 'GET', path: '/v1/models', description: 'Available AI models', price: '$0.001' },
    ],
  },
  'private-risk-desk': {
    name: 'PrivateRiskDesk',
    url: process.env.RISK_DESK_URL || 'http://localhost:4040',
    endpoints: [
      { method: 'POST', path: '/analyze', description: 'Private risk analysis', price: '$0.01', body: { query: 'overall protocol health' } },
    ],
  },
};

// ─── x402 Discovery Format (/.well-known/x402) ───────────────────────────────
// This is what AgentCash's discover_api_endpoints tool reads.
// Our services expose this at /.well-known/x402 for AgentCash compatibility.

function buildX402Discovery(service, baseUrl) {
  return {
    origin: baseUrl,
    version: '1',
    payment: {
      standard: 'x402',
      asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', // USDC on Base
      network: 'eip155:8453',
      receiver: '0xed2ceca9de162c4f2337d7c1ab44ee9c427709da',
    },
    endpoints: service.endpoints.map(ep => ({
      path: ep.path,
      method: ep.method,
      description: ep.description,
      price: ep.price,
      paymentScheme: 'exact',
    })),
  };
}

// ─── x402 Payment Simulator ───────────────────────────────────────────────────
// Simulates the AgentCash payment flow without a live wallet.
// With a real wallet: use viem signTypedData to sign EIP-3009.

function buildMockXPayment(paymentRequired) {
  const accepted = paymentRequired.accepts[0];
  const validBefore = Math.floor(Date.now() / 1000) + (accepted.maxTimeoutSeconds || 300);

  // In production AgentCash flow: sign with viem walletClient.signTypedData
  // using EIP-3009 TransferWithAuthorization typed data
  const mockSignature = '0x' + 'a'.repeat(130); // placeholder — real: EIP-3009 sig

  const xPaymentObj = {
    scheme: accepted.scheme,
    network: accepted.network,
    payload: {
      from: '0xYourAgentCashWallet',   // AgentCash wallet address
      to: accepted.payTo,
      value: accepted.maxAmountRequired,
      validAfter: '0',
      validBefore: validBefore.toString(),
      nonce: '0x' + [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join(''),
      version: '2',
      signature: mockSignature,
    },
  };

  return Buffer.from(JSON.stringify(xPaymentObj)).toString('base64');
}

// ─── Service Prober ───────────────────────────────────────────────────────────

async function probeService(serviceKey, service, endpoint) {
  const url = `${service.url}${endpoint.path}`;
  const method = endpoint.method || 'GET';
  const body = endpoint.body ? JSON.stringify(endpoint.body) : undefined;

  const fetchOptions = {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body,
    signal: AbortSignal.timeout(5000),
  };

  // Step 1: Initial request
  let res;
  try {
    res = await fetch(url, fetchOptions);
  } catch (e) {
    return {
      service: serviceKey,
      endpoint: `${method} ${endpoint.path}`,
      status: 'offline',
      note: 'Service not reachable in this environment — x402 flow shown below',
      x402Flow: {
        step1: `${method} ${url}`,
        step2: 'Server responds 402 + Payment-Required header',
        step3: 'AgentCash reads 402, signs EIP-3009 USDC payment',
        step4: `Retry ${method} ${url} with X-Payment header`,
        step5: 'Server verifies signature → returns data + settlement tx',
        price: endpoint.price,
        payTo: '0xed2ceca9de162c4f2337d7c1ab44ee9c427709da',
        asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        network: 'Base (eip155:8453)',
      },
    };
  }

  // Step 2: Handle 402
  if (res.status === 402) {
    const paymentRequiredHeader = res.headers.get('payment-required');
    let paymentRequired = null;

    if (paymentRequiredHeader) {
      paymentRequired = JSON.parse(
        Buffer.from(paymentRequiredHeader, 'base64').toString('utf8')
      );
    }

    const body402 = await res.json().catch(() => ({}));

    console.log(`  ← 402 Payment Required`);
    if (paymentRequired?.accepts?.[0]) {
      const a = paymentRequired.accepts[0];
      console.log(`     price:   ${a.maxAmountRequired} USDC units (${Number(a.maxAmountRequired) / 1e6} USDC)`);
      console.log(`     payTo:   ${a.payTo}`);
      console.log(`     network: ${a.network}`);
      console.log(`     scheme:  ${a.scheme}`);
    }

    // Step 3: Build X-Payment (simulate AgentCash)
    const xPayment = paymentRequired ? buildMockXPayment(paymentRequired) : null;
    console.log(`  ✍  [AgentCash] signing EIP-3009 USDC payment...`);

    // Step 4: Retry with payment
    if (xPayment) {
      const res2 = await fetch(url, {
        method,
        headers: {
          'X-Payment': xPayment,
          ...(endpoint.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);

      if (res2?.status === 200) {
        const data = await res2.json().catch(() => ({}));
        console.log(`  ✓ 200 — payment accepted, data received`);
        return { service: serviceKey, endpoint: `${method} ${endpoint.path}`, status: 'paid', price: endpoint.price, data };
      }
    }

    return {
      service: serviceKey,
      endpoint: `${method} ${endpoint.path}`,
      status: '402_shown',
      price: endpoint.price,
      paymentRequired: paymentRequired?.accepts?.[0] || body402,
      note: 'AgentCash would sign EIP-3009 USDC here and retry',
    };
  }

  if (res.status === 200) {
    const data = await res.json().catch(() => ({}));
    return { service: serviceKey, endpoint: `${method} ${endpoint.path}`, status: 'ok', data };
  }

  return { service: serviceKey, endpoint: `${method} ${endpoint.path}`, status: res.status };
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════════╗');
  console.log('║         AgentCash × delu — x402 API Demo                     ║');
  console.log('║         agentcash.dev   ×   github.com/deluagent             ║');
  console.log('╚═══════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log('AgentCash gives AI agents a single USDC wallet to pay for any');
  console.log('x402-compatible API. delu produces four such APIs on Base.');
  console.log('');
  console.log('Payment standard: x402 (HTTP 402 + EIP-3009 USDC on Base)');
  console.log('AgentCash wallet: ~/.agentcash/wallet.json (auto-managed)');
  console.log('Discovery:        /.well-known/x402 on each service');
  console.log('');

  // ─── Step 1: Discovery ─────────────────────────────────────────────────────
  console.log('━━━ Step 1: Discovery (/.well-known/x402) ━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('AgentCash runs: npx agentcash discover <service-url>');
  console.log('This fetches /.well-known/x402 — the x402 endpoint manifest.');
  console.log('');

  for (const [key, service] of Object.entries(SERVICES)) {
    const discovery = buildX402Discovery(service, service.url);
    console.log(`[${service.name}] ${service.url}/.well-known/x402`);
    console.log(`  Network: Base (eip155:8453) | Asset: USDC`);
    for (const ep of discovery.endpoints) {
      console.log(`  ${ep.method.padEnd(4)} ${ep.path.padEnd(50)} ${ep.price}`);
    }
    console.log('');
  }

  // ─── Step 2: 402 Flow ──────────────────────────────────────────────────────
  console.log('━━━ Step 2: x402 Payment Flow ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('AgentCash flow per request:');
  console.log('  1. GET/POST endpoint (no auth)');
  console.log('  2. ← 402 Payment Required + Payment-Required header (base64 JSON)');
  console.log('  3. ✍  Sign EIP-3009 transferWithAuthorization (USDC, Base)');
  console.log('  4. → Retry with X-Payment: <base64 signed authorization>');
  console.log('  5. ← 200 + data + {x402: {settled: true, txHash: "0x..."}}');
  console.log('');

  const results = [];

  for (const [key, service] of Object.entries(SERVICES)) {
    console.log(`─── ${service.name} (${service.url}) ───────────────────────────`);

    for (const endpoint of service.endpoints) {
      console.log(`\n→ ${endpoint.method} ${service.url}${endpoint.path}`);
      const result = await probeService(key, service, endpoint);
      results.push(result);
    }

    console.log('');
  }

  // ─── Step 3: Summary ───────────────────────────────────────────────────────
  console.log('━━━ Step 3: Summary ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('Service           Endpoint                     Status    Price');
  console.log('────────────────────────────────────────────────────────────────');
  for (const r of results) {
    const svc = r.service.padEnd(18);
    const ep  = r.endpoint.padEnd(30);
    const st  = (r.status).padEnd(10);
    const pr  = r.price || 'n/a';
    console.log(`${svc}${ep} ${st} ${pr}`);
  }

  console.log('');
  console.log('━━━ AgentCash Integration ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
  console.log('To use delu services with AgentCash:');
  console.log('');
  console.log('  # Install AgentCash');
  console.log('  npx agentcash onboard');
  console.log('');
  console.log('  # Discover delu APIs');
  console.log('  npx agentcash discover https://reputation-oracle.deluagent.xyz');
  console.log('  npx agentcash discover https://price-oracle.deluagent.xyz');
  console.log('  npx agentcash discover https://venice-proxy.deluagent.xyz');
  console.log('  npx agentcash discover https://risk-desk.deluagent.xyz');
  console.log('');
  console.log('  # Call a paid endpoint (AgentCash pays automatically)');
  console.log('  npx agentcash fetch https://price-oracle.deluagent.xyz/price/ETH');
  console.log('  npx agentcash fetch https://reputation-oracle.deluagent.xyz/reputation/0x...');
  console.log('');
  console.log('  # Or ask your agent (Claude Code, Cursor, etc.) with AgentCash MCP:');
  console.log('  "Use AgentCash to fetch the ETH price from price-oracle.deluagent.xyz"');
  console.log('');
  console.log('Payment: USDC on Base | Receiver: 0xed2ceca9de162c4f2337d7c1ab44ee9c427709da');
  console.log('Standard: x402 (https://x402.org) | Chain: eip155:8453');
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════════╗');
  console.log('║  delu APIs are fully x402-compatible — AgentCash agents can  ║');
  console.log('║  discover and pay for them with zero configuration.           ║');
  console.log('╚═══════════════════════════════════════════════════════════════╝');
  console.log('');
}

main().catch(console.error);
