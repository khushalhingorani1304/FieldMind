# FieldMind

AI-powered agricultural intelligence platform.

## Project Structure

```
fieldmind/
├── frontend/          # Next.js 14 (App Router, TypeScript, Tailwind CSS, shadcn/ui)
├── backend/           # FastAPI (Python 3.11+)
├── contracts/         # Solidity smart contracts (Hardhat, Ethereum Sepolia)
├── n8n-workflows/     # Exported n8n workflow JSON files
├── ml/                # ML model scripts (torchgeo, statsforecast)
├── docker-compose.yml # Local dev orchestration
├── .env.example       # All required env vars
└── README.md
```

## Getting Started

### Prerequisites

- Node.js >= 20
- Python >= 3.11
- Docker & Docker Compose

### Setup

```bash
# Clone and install
git clone git@github.com:NandishwarSingh/FieldMind.git
cd FieldMind
cp .env.example .env

# Install frontend dependencies
cd frontend && npm install && cd ..

# Install backend dependencies
cd backend && pip install -e . && cd ..

# Install root dev dependencies
npm install
```

### Development

```bash
# Run both frontend and backend concurrently
npm run dev

# Or run individually
npm run dev:frontend   # Next.js on port 3000
npm run dev:backend    # FastAPI on port 8000
```

### Docker

```bash
docker compose up
```

- **Frontend:** http://localhost:3000
- **Backend:** http://localhost:8000
- **Postgres:** localhost:5432

## Smart Contracts

```bash
cd contracts
npx hardhat compile
npx hardhat test
```
