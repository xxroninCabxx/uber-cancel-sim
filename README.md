# Uber Cancellation Rate Simulator

An interactive tool for Uber drivers to calculate exactly how many consecutive completed trips are needed to bring their cancellation rate below a target threshold.

## Features

- **Rolling 100-trip window visualizer** — 100 squares showing your current cancelled vs. completed trips
- **Trips needed calculator** — worst-case conservative formula: `N = (cancels × 100 / target%) − 100`
- **Eligibility date projection** — estimates your goal date based on average weekly ride count
- **Projection breakdown** — Today / Midpoint / Goal rate trajectory with the formula shown inline
- **Quick target presets** — 1%, 2%, 3%, 5%, 8%, 10% buttons plus custom input
- **Mobile responsive** — works on phone and desktop

## Math Model

Uses the **worst-case conservative model**: assumes your cancelled trips are the most recent in your window (last to fall off), giving the maximum trips needed. Formula:

```
N ≥ (cancelledTrips × 100 / targetRate%) − 100
```

**Example:** 5 cancels, 2% target → N = (5 × 100 / 2) − 100 = **150 trips**
Rate after: 5 / (100 + 150) = 5 / 250 = **2.00%** ✓

## Tech Stack

- React + TypeScript + Vite
- Tailwind CSS v3 + shadcn/ui
- Express (static server)
- General Sans font (Fontshare)

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:5000](http://localhost:5000).

## Build

```bash
npm run build
```

Output goes to `dist/public/`.

## License

MIT
