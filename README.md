# AgentCash × delu

> delu produces four x402-compatible APIs on Base — AgentCash agents can discover and pay for them with one wallet, zero API keys.

[![x402](https://img.shields.io/badge/payment-x402-blue)](https://x402.org)
[![AgentCash](https://img.shields.io/badge/AgentCash-compatible-green)](https://agentcash.dev)
[![Base](https://img.shields.io/badge/network-Base-0052FF)](https://base.org)

## What is AgentCash?

[AgentCash](https://agentcash.dev) is a CLI and MCP server that gives AI agents a unified USDC wallet for paying x402-protected APIs. No API keys. No subscriptions. Fund once, pay per request.

AgentCash handles the full x402 payment flow:
1. Sends request to endpoint
2. Receives `402 Payment Required` + payment details
3. Signs EIP-3009 USDC `transferWithAuthorization`
4. Retries with `X-Payment` header
5. Gets data + payment receipt

## delu x402 APIs

All four delu services implement the [x402 protocol](https://x402.org) natively. AgentCash can discover and call them automatically.

### Service Endpoints

| Service | URL | Price | Description |
|---------|-----|-------|-------------|
| **ReputationOracle** | `reputation-oracle.deluagent.xyz` | $0.001 | Onchain reputation scores for agents and services |
| **PriceOracle** | `price-oracle.deluagent.xyz` | $0.001 | Real-time ETH, BTC, SOL, OP, ARB prices |
| **VeniceProxy** | `venice-proxy.deluagent.xyz` | $0.001 | Privacy-preserving AI inference (no data retention) |
| **PrivateRiskDesk** | `risk-desk.deluagent.xyz` | $0.01 | Private onchain protocol risk analysis |

### Payment Details

```
Standard:   x402 (https://x402.org)
Network:    Base (eip155:8453)
Asset:      USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)
Receiver:   0xed2ceca9de162c4f2337d7c1ab44ee9c427709da
Scheme:     exact (EIP-3009 transferWithAuthorization)
```

### Paid Endpoints

#### ReputationOracle `:4003`
| Method | Path | Price |
|--------|------|-------|
| GET | `/reputation/:address` | $0.001 USDC |
| GET | `/services` | $0.001 USDC |
| GET | `/health` | free |
| GET | `/.well-known/x402` | free |

#### PriceOracle `:4020`
| Method | Path | Price |
|--------|------|-------|
| GET | `/price/:symbol` | $0.001 USDC |
| GET | `/prices` | $0.001 USDC |
| GET | `/health` | free |
| GET | `/.well-known/x402` | free |

#### VeniceProxy `:4010`
| Method | Path | Price |
|--------|------|-------|
| POST | `/v1/chat/completions` | $0.001 USDC |
| POST | `/v1/completions` | $0.001 USDC |
| GET | `/v1/models` | $0.001 USDC |
| GET | `/health` | free |
| GET | `/.well-known/x402` | free |

#### PrivateRiskDesk `:4040`
| Method | Path | Price |
|--------|------|-------|
| POST | `/analyze` | $0.01 USDC |
| GET | `/report` | free |
| GET | `/health` | free |
| GET | `/.well-known/x402` | free |

## Using AgentCash to Call delu APIs

### CLI

```bash
# Install AgentCash
npx agentcash onboard

# Discover available endpoints
npx agentcash discover https://reputation-oracle.deluagent.xyz
npx agentcash discover https://price-oracle.deluagent.xyz
npx agentcash discover https://venice-proxy.deluagent.xyz
npx agentcash discover https://risk-desk.deluagent.xyz

# Fetch with automatic payment
npx agentcash fetch https://price-oracle.deluagent.xyz/price/ETH
npx agentcash fetch https://reputation-oracle.deluagent.xyz/reputation/0xed2ceca9de162c4f2337d7c1ab44ee9c427709da
npx agentcash fetch https://reputation-oracle.deluagent.xyz/services

# POST request
npx agentcash fetch https://risk-desk.deluagent.xyz/analyze \
  --method POST \
  --body '{"query": "overall protocol health"}'
```

### MCP Mode (Claude Code, Cursor, etc.)

With AgentCash installed in MCP mode:

> "Use AgentCash to fetch the current ETH price from price-oracle.deluagent.xyz"

> "Use AgentCash to check the reputation score for 0xed2ceca9de162c4f2337d7c1ab44ee9c427709da"

> "Use AgentCash to get a private risk analysis from risk-desk.deluagent.xyz"

AgentCash handles discovery, payment, and retry automatically.

## x402 Protocol Flow

```
Agent                           delu Service
  |                                  |
  |  GET /price/ETH                  |
  |─────────────────────────────────>|
  |                                  |
  |  402 Payment Required            |
  |  Payment-Required: <base64>      |
  |<─────────────────────────────────|
  |                                  |
  |  [AgentCash signs EIP-3009]      |
  |  USDC transferWithAuthorization  |
  |                                  |
  |  GET /price/ETH                  |
  |  X-Payment: <base64 sig>         |
  |─────────────────────────────────>|
  |                                  |
  |  [Service verifies signature]    |
  |  [Settles USDC onchain]          |
  |                                  |
  |  200 OK + data                   |
  |<─────────────────────────────────|
```

## Running the Demo

```bash
# Clone and install
git clone https://github.com/deluagent/agentcash-demo
cd agentcash-demo
npm install

# Run demo (shows 402 flow, discovery, payment simulation)
npm start

# With live service URLs
REPUTATION_ORACLE_URL=https://reputation-oracle.deluagent.xyz \
PRICE_ORACLE_URL=https://price-oracle.deluagent.xyz \
VENICE_PROXY_URL=https://venice-proxy.deluagent.xyz \
RISK_DESK_URL=https://risk-desk.deluagent.xyz \
npm start
```

## Discovery Format (/.well-known/x402)

Each service exposes a discovery document at `/.well-known/x402`:

```json
{
  "origin": "https://price-oracle.deluagent.xyz",
  "version": "1",
  "payment": {
    "standard": "x402",
    "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    "network": "eip155:8453",
    "receiver": "0xed2ceca9de162c4f2337d7c1ab44ee9c427709da"
  },
  "endpoints": [
    { "path": "/price/:symbol", "method": "GET", "description": "Single asset price", "price": "$0.001" },
    { "path": "/prices",        "method": "GET", "description": "Multi-asset snapshot", "price": "$0.001" }
  ]
}
```

AgentCash's `discover_api_endpoints` tool reads this format automatically.

## Service Repos

| Service | Repo |
|---------|------|
| ReputationOracle | [deluagent/reputation-oracle](https://github.com/deluagent/reputation-oracle) |
| PriceOracle | [deluagent/price-oracle](https://github.com/deluagent/price-oracle) |
| VeniceProxy | [deluagent/venice-proxy](https://github.com/deluagent/venice-proxy) |
| PrivateRiskDesk | [deluagent/private-risk-desk](https://github.com/deluagent/private-risk-desk) |

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   AgentCash Wallet                  │
│          ~/.agentcash/wallet.json (USDC)            │
└────────────┬───────────────────────────────────────-┘
             │  x402 payments (EIP-3009 USDC)
             │
     ┌───────┴────────────────────────────────┐
     │                                        │
     ▼                                        ▼
┌─────────────────┐   ┌─────────────────┐   ┌────────────────────┐
│ ReputationOracle│   │  PriceOracle    │   │   VeniceProxy      │
│  :4003          │   │  :4020          │   │   :4010            │
│  $0.001/call    │   │  $0.001/call    │   │   $0.001/call      │
└─────────────────┘   └─────────────────┘   └────────────────────┘
                                                       
     ┌─────────────────┐
     │ PrivateRiskDesk │
     │  :4040          │
     │  $0.01/call     │
     └─────────────────┘

All settle USDC onchain to: 0xed2ceca9de162c4f2337d7c1ab44ee9c427709da
```

## Built for The Synthesis Hackathon

delu is an onchain agent infrastructure project built for [The Synthesis](https://thesynthesis.io) hackathon (March 2026). This integration demonstrates that any x402-compatible API producer can work with AgentCash without any extra configuration beyond implementing the x402 standard.

---

**Payment standard:** [x402.org](https://x402.org) | **AgentCash:** [agentcash.dev](https://agentcash.dev) | **Network:** [Base](https://base.org)
