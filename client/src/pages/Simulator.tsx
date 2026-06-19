import { useState, useMemo, useCallback } from "react";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Info, CheckCircle2, XCircle, TrendingDown,
  Calendar, Zap, AlertTriangle,
} from "lucide-react";

// ─── Math Model ───────────────────────────────────────────────────────────────
//
// WORST-CASE / CONSERVATIVE MODEL (most protective for drivers)
//
// Uber's cancellation rate = cancelled trips / last 100 trips.
// This simulator uses the WORST-CASE model: it assumes your cancelled trips
// are the most recent ones — meaning they will be the LAST to fall off the
// window as you complete more rides.
//
// Under this assumption, completing N consecutive trips WITHOUT cancelling:
//   - Your total recent trip count grows to (100 + N)
//   - Your cancelled count stays the same (no new cancels)
//   - Your rate = cancelledTrips / (100 + N)
//
// To reach a target rate T% (as decimal T/100):
//   cancelledTrips / (100 + N) ≤ T / 100
//   100 + N ≥ cancelledTrips * 100 / T
//   N ≥ cancelledTrips * 100 / T  −  100
//
// Example: 5 cancels, target 2%
//   N ≥ 5 * 100 / 2 − 100 = 250 − 100 = 150
//   Rate after 150: 5 / 250 = 2.00% exactly ✓
//
// This is CONSERVATIVE. In practice you may need fewer trips if your
// cancellations are older in the window and fall off sooner.

function calcSimulation(
  cancelledTrips: number,
  targetRate: number,  // percentage (e.g. 2 means 2%)
  weeklyRides: number
) {
  const WINDOW = 100;
  const completedTrips = WINDOW - cancelledTrips;
  const currentRate = (cancelledTrips / WINDOW) * 100;
  const alreadyEligible = currentRate <= targetRate;

  let tripsNeeded = 0;
  if (!alreadyEligible) {
    if (targetRate <= 0) {
      // Would need infinite trips; cap display at a large number
      tripsNeeded = 9999;
    } else {
      // N ≥ cancelledTrips * 100 / targetRate − 100
      const raw = (cancelledTrips * 100) / targetRate - WINDOW;
      tripsNeeded = Math.ceil(Math.max(0, raw));
    }
  }

  // Rate after goal: cancelledTrips / (100 + tripsNeeded)
  const rateAfter =
    tripsNeeded === 0
      ? currentRate
      : (cancelledTrips / (WINDOW + tripsNeeded)) * 100;

  // Date projection
  const dailyRides = weeklyRides / 7;
  const daysNeeded = dailyRides > 0 ? tripsNeeded / dailyRides : Infinity;
  const eligibilityDate = isFinite(daysNeeded)
    ? new Date(Date.now() + daysNeeded * 24 * 60 * 60 * 1000)
    : null;

  return {
    currentRate,
    completedTrips,
    cancelledTrips,
    tripsNeeded,
    rateAfter,
    daysNeeded,
    eligibilityDate,
    alreadyEligible,
  };
}

// ─── Progress Ring ────────────────────────────────────────────────────────────
function ProgressRing({
  rate, size = 156, stroke = 13, target,
}: { rate: number; size?: number; stroke?: number; target: number }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  // Fill = inverse of rate (more fill = lower cancel rate)
  const pct = Math.max(0, Math.min(1, 1 - rate / 100));
  const offset = circ * (1 - pct);
  const ringClass =
    rate > 10 ? "ring-fill--danger" : rate > target ? "ring-fill--warn" : "ring-fill";

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle className="ring-track" cx={size/2} cy={size/2} r={r}
          fill="none" strokeWidth={stroke} />
        <circle className={`ring-fill ${ringClass}`} cx={size/2} cy={size/2} r={r}
          fill="none" strokeWidth={stroke}
          strokeDasharray={circ} strokeDashoffset={offset} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
        <span className="text-2xl font-bold text-white leading-none">
          {rate.toFixed(1)}%
        </span>
        <span className="text-xs" style={{ color: "var(--txt-muted)" }}>cancel rate</span>
      </div>
    </div>
  );
}

// ─── Trip Grid ────────────────────────────────────────────────────────────────
function TripGrid({ cancelled, completed }: { cancelled: number; completed: number }) {
  const cells = Array.from({ length: 100 }, (_, i) => {
    if (i < cancelled) return "cancelled";
    if (i < cancelled + completed) return "completed";
    return "empty";
  });

  return (
    <TooltipProvider delayDuration={80}>
      <div className="space-y-2">
        <div
          className="grid gap-[3px]"
          style={{ gridTemplateColumns: "repeat(20, minmax(0, 1fr))" }}
          role="img"
          aria-label={`100-trip window: ${cancelled} cancelled, ${completed} completed`}
          data-testid="trip-grid"
        >
          {cells.map((type, i) => (
            <Tooltip key={i}>
              <TooltipTrigger asChild>
                <div
                  className={`trip-cell trip-cell--${type}`}
                  data-testid={`cell-${i}`}
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs px-2 py-1">
                {type === "cancelled" ? `Trip ${i+1} — cancelled` :
                 type === "completed" ? `Trip ${i+1} — completed ✓` :
                 `Trip ${i+1} — (not yet in window)`}
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
        <div className="flex gap-4 flex-wrap text-xs" style={{ color: "var(--txt-muted)" }}>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[2px] inline-block" style={{ background: "var(--danger)" }} />
            Cancelled ({cancelled})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[2px] inline-block" style={{ background: "var(--brand)" }} />
            Completed ({completed})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[2px] inline-block" style={{ background: "var(--bdr)" }} />
            Remaining slots ({100 - cancelled - completed})
          </span>
        </div>
      </div>
    </TooltipProvider>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({
  icon: Icon, label, value, sub, variant = "default",
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  variant?: "default" | "green" | "warn";
}) {
  const bg =
    variant === "green" ? "background:rgba(6,193,103,0.08)" :
    variant === "warn"  ? "background:rgba(245,166,35,0.08)" :
    `background:var(--surf-2)`;
  const glowClass =
    variant === "green" ? "glow-green" : variant === "warn" ? "glow-warn" : "";
  const valColor =
    variant === "green" ? "color:var(--brand)" :
    variant === "warn"  ? "color:var(--warn)" : "color:var(--txt)";

  return (
    <div
      className={`rounded-xl p-3 flex flex-col gap-1.5 border border-transparent ${glowClass}`}
      style={{ [bg.split(":")[0]]: bg.split(":").slice(1).join(":") }}
      data-testid={`stat-${label.toLowerCase().replace(/\s+/g,"-")}`}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide"
        style={{ color: "var(--txt-muted)" }}>
        <Icon size={13} style={{ color: variant === "green" ? "var(--brand)" : variant === "warn" ? "var(--warn)" : "var(--txt-muted)" }} />
        {label}
      </div>
      <div className="text-lg font-bold leading-tight break-words" style={{ [valColor.split(":")[0]]: valColor.split(":").slice(1).join(":") }}>
        {value}
      </div>
      {sub && <div className="text-xs" style={{ color: "var(--txt-muted)" }}>{sub}</div>}
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(d: Date) {
  return d.toLocaleDateString("en-US", {
    weekday: "short", month: "long", day: "numeric", year: "numeric",
  });
}
function fmtDuration(days: number) {
  if (days < 1) return "< 1 day";
  const d = Math.ceil(days);
  if (d < 7) return `~${d} day${d === 1 ? "" : "s"}`;
  const w = Math.floor(d / 7), r = d % 7;
  return r === 0 ? `~${w} wk` : `~${w}w ${r}d`;
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function Simulator() {
  const [cancelled, setCancelled] = useState(5);
  const [targetRate, setTargetRate] = useState(2);
  const [weekly, setWeekly] = useState(40);
  const [customTarget, setCustomTarget] = useState("");

  const effectiveTarget = customTarget !== "" ? (parseFloat(customTarget) || 0) : targetRate;

  const sim = useMemo(
    () => calcSimulation(cancelled, effectiveTarget, weekly),
    [cancelled, effectiveTarget, weekly]
  );

  const handleCancelSlider = useCallback((v: number[]) => setCancelled(v[0]), []);
  const handleTargetSlider = useCallback((v: number[]) => {
    setTargetRate(v[0]);
    setCustomTarget("");
  }, []);
  const handleWeeklySlider = useCallback((v: number[]) => setWeekly(v[0]), []);

  return (
    <div className="min-h-screen" style={{ background: "var(--surf-0)", color: "var(--txt)" }}>

      {/* Header */}
      <header className="sticky top-0 z-10 border-b" style={{ background: "rgba(18,18,18,0.95)", borderColor: "var(--bdr)", backdropFilter: "blur(8px)" }}>
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-2.5">
          <svg aria-label="Shield icon" viewBox="0 0 32 32" fill="none" className="w-6 h-6 shrink-0">
            <path d="M16 2L4 7v9c0 6.627 5.373 12 12 12s12-5.373 12-12V7L16 2z"
              stroke="var(--brand)" strokeWidth="2" fill="var(--brand-faint)" />
            <path d="M11 16l3.5 3.5L21 12" stroke="var(--brand)" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-none whitespace-nowrap text-white">
              Cancellation Rate Simulator
            </h1>
            <p className="text-xs hidden sm:block mt-0.5" style={{ color: "var(--txt-muted)" }}>
              Rolling 100-trip window · Uber drivers
            </p>
          </div>
          <div className="ml-auto shrink-0">
            <Badge variant="outline" className="text-xs whitespace-nowrap"
              style={{ borderColor: "var(--brand)", color: "var(--brand)", background: "var(--brand-faint)" }}
              data-testid="badge-window">
              Last 100 trips
            </Badge>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-5 space-y-4">

        {/* Ring + Stats */}
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-4 items-start">

          {/* Ring Card */}
          <div className="rounded-2xl p-5 flex flex-col items-center gap-3 border"
            style={{ background: "var(--surf-1)", borderColor: "var(--bdr)" }}>
            <ProgressRing rate={sim.currentRate} target={effectiveTarget} />
            <div className="text-center">
              {sim.alreadyEligible ? (
                <p className="text-xs font-semibold flex items-center gap-1 justify-center"
                  style={{ color: "var(--brand)" }}>
                  <CheckCircle2 size={12} /> At or below {effectiveTarget}% target
                </p>
              ) : (
                <p className="text-xs font-semibold flex items-center gap-1 justify-center"
                  style={{ color: "var(--warn)" }}>
                  <AlertTriangle size={12} /> Above {effectiveTarget}% target
                </p>
              )}
              <p className="text-xs mt-0.5" style={{ color: "var(--txt-muted)" }}>
                {sim.cancelledTrips} cancelled / 100 trips
              </p>
            </div>
          </div>

          {/* Stat Grid */}
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              icon={TrendingDown}
              label="Trips Needed"
              value={
                sim.alreadyEligible ? "0" :
                sim.tripsNeeded >= 9999 ? "∞" :
                sim.tripsNeeded.toLocaleString()
              }
              sub={
                sim.alreadyEligible ? "Already eligible" :
                `To reach ≤${effectiveTarget}%`
              }
              variant={sim.alreadyEligible ? "green" : "warn"}
            />
            <StatCard
              icon={Calendar}
              label="Est. Eligibility"
              value={
                sim.alreadyEligible ? "Now" :
                sim.eligibilityDate ? fmtDate(sim.eligibilityDate) : "N/A"
              }
              sub={
                !sim.alreadyEligible && isFinite(sim.daysNeeded)
                  ? fmtDuration(sim.daysNeeded)
                  : undefined
              }
              variant={sim.alreadyEligible ? "green" : "default"}
            />
            <StatCard
              icon={CheckCircle2}
              label="Completed"
              value={sim.completedTrips.toString()}
              sub="In current window"
            />
            <StatCard
              icon={Zap}
              label="Rate at Goal"
              value={sim.alreadyEligible ? `${sim.currentRate.toFixed(1)}%` : `${sim.rateAfter.toFixed(2)}%`}
              sub={
                !sim.alreadyEligible && sim.tripsNeeded > 0
                  ? `After ${sim.tripsNeeded.toLocaleString()} more trips`
                  : "Current"
              }
              variant={sim.rateAfter <= effectiveTarget ? "green" : "default"}
            />
          </div>
        </div>

        {/* 100-Trip Window Grid */}
        <div className="rounded-2xl p-5 border space-y-3"
          style={{ background: "var(--surf-1)", borderColor: "var(--bdr)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white">100-Trip Window</h2>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info size={13} className="cursor-help" style={{ color: "var(--txt-muted)" }} />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs">
                    Your current 100-trip window. Each square is one trip.
                    Red = cancelled, green = completed.
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            {!sim.alreadyEligible && sim.tripsNeeded < 9999 && (
              <span className="text-xs font-medium" style={{ color: "var(--warn)" }}>
                {sim.tripsNeeded.toLocaleString()} more trips to goal
              </span>
            )}
            {sim.alreadyEligible && (
              <span className="text-xs font-medium" style={{ color: "var(--brand)" }}>
                Goal reached ✓
              </span>
            )}
          </div>
          <TripGrid cancelled={sim.cancelledTrips} completed={sim.completedTrips} />
        </div>

        {/* Controls */}
        <div className="rounded-2xl p-5 border space-y-5"
          style={{ background: "var(--surf-1)", borderColor: "var(--bdr)" }}>
          <h2 className="text-sm font-semibold text-white">Your Numbers</h2>

          {/* Cancelled */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-white flex items-center gap-1.5">
                <XCircle size={14} style={{ color: "var(--danger)" }} />
                Cancelled trips (out of last 100)
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number" min={0} max={100} value={cancelled}
                  onChange={e => setCancelled(Math.min(100, Math.max(0, parseInt(e.target.value)||0)))}
                  className="w-16 h-8 text-center text-sm border"
                  style={{ background: "var(--surf-3)", borderColor: "var(--bdr)", color: "var(--txt)" }}
                  data-testid="input-cancelled"
                />
                <span className="text-xs" style={{ color: "var(--txt-muted)" }}>/ 100</span>
              </div>
            </div>
            <Slider value={[cancelled]} onValueChange={handleCancelSlider}
              min={0} max={30} step={1} data-testid="slider-cancelled" />
            <div className="flex justify-between text-xs" style={{ color: "var(--txt-faint)" }}>
              <span>0</span>
              <span style={{ color: "var(--txt-muted)" }}>
                Current rate:{" "}
                <strong style={{ color: sim.currentRate > effectiveTarget ? "var(--danger)" : "var(--brand)" }}>
                  {sim.currentRate.toFixed(1)}%
                </strong>
              </span>
              <span>30+</span>
            </div>
          </div>

          <Separator style={{ background: "var(--bdr)" }} />

          {/* Target Rate */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-white flex items-center gap-1.5">
                <TrendingDown size={14} style={{ color: "var(--brand)" }} />
                Target cancellation rate
              </Label>
              <div className="flex items-center gap-1">
                <Input
                  type="number" min={0} max={20} step={0.5}
                  value={customTarget !== "" ? customTarget : targetRate}
                  onChange={e => setCustomTarget(e.target.value)}
                  onBlur={() => {
                    const v = parseFloat(customTarget);
                    if (!isNaN(v) && v >= 0 && v <= 20) { setTargetRate(v); }
                    setCustomTarget("");
                  }}
                  className="w-16 h-8 text-center text-sm border"
                  style={{ background: "var(--surf-3)", borderColor: "var(--bdr)", color: "var(--txt)" }}
                  data-testid="input-target"
                />
                <span className="text-sm" style={{ color: "var(--txt-muted)" }}>%</span>
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              {[1, 2, 3, 5, 8, 10].map(r => (
                <button key={r}
                  onClick={() => { setTargetRate(r); setCustomTarget(""); }}
                  className="px-3 py-1 rounded-full text-xs font-medium transition-all border"
                  style={{
                    background: effectiveTarget === r ? "var(--brand)" : "var(--surf-3)",
                    borderColor: effectiveTarget === r ? "var(--brand)" : "var(--bdr)",
                    color: effectiveTarget === r ? "#000" : "var(--txt-muted)",
                  }}
                  data-testid={`btn-target-${r}`}>
                  {r}%
                </button>
              ))}
            </div>
            <Slider value={[targetRate]} onValueChange={handleTargetSlider}
              min={1} max={10} step={0.5} data-testid="slider-target" />
          </div>

          <Separator style={{ background: "var(--bdr)" }} />

          {/* Weekly Rides */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium text-white flex items-center gap-1.5">
                <Calendar size={14} style={{ color: "var(--txt-muted)" }} />
                Average weekly rides
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number" min={1} max={200} value={weekly}
                  onChange={e => setWeekly(Math.min(200, Math.max(1, parseInt(e.target.value)||1)))}
                  className="w-16 h-8 text-center text-sm border"
                  style={{ background: "var(--surf-3)", borderColor: "var(--bdr)", color: "var(--txt)" }}
                  data-testid="input-weekly"
                />
                <span className="text-xs" style={{ color: "var(--txt-muted)" }}>/ wk</span>
              </div>
            </div>
            <Slider value={[weekly]} onValueChange={handleWeeklySlider}
              min={5} max={120} step={5} data-testid="slider-weekly" />
            <div className="flex justify-between text-xs" style={{ color: "var(--txt-faint)" }}>
              <span>5/wk</span>
              <span style={{ color: "var(--txt-muted)" }}>≈ {(weekly/7).toFixed(1)} trips/day</span>
              <span>120/wk</span>
            </div>
          </div>
        </div>

        {/* Projection Breakdown (only when not eligible) */}
        {!sim.alreadyEligible && sim.tripsNeeded < 9999 && (
          <div className="rounded-2xl p-5 border space-y-4"
            style={{ background: "var(--surf-1)", borderColor: "var(--bdr)" }}
            data-testid="section-projection">
            <h2 className="text-sm font-semibold text-white">Projection Breakdown</h2>

            {/* 3-step journey */}
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                {
                  label: "Today",
                  val: `${sim.currentRate.toFixed(1)}%`,
                  note: "Current rate",
                  col: "var(--danger)",
                },
                {
                  label: "Midpoint",
                  val: (() => {
                    const half = Math.floor(sim.tripsNeeded / 2);
                    return `${(cancelled / (100 + half) * 100).toFixed(1)}%`;
                  })(),
                  note: `After ${Math.floor(sim.tripsNeeded/2)} trips`,
                  col: "var(--warn)",
                },
                {
                  label: "Goal",
                  val: `${sim.rateAfter.toFixed(2)}%`,
                  note: `After ${sim.tripsNeeded.toLocaleString()} trips`,
                  col: "var(--brand)",
                },
              ].map(step => (
                <div key={step.label} className="rounded-xl p-3 border"
                  style={{ background: "var(--surf-2)", borderColor: "var(--bdr)" }}>
                  <div className="text-xs mb-1" style={{ color: "var(--txt-muted)" }}>{step.label}</div>
                  <div className="text-lg font-bold" style={{ color: step.col }}>{step.val}</div>
                  <div className="text-xs mt-0.5" style={{ color: "var(--txt-faint)" }}>{step.note}</div>
                </div>
              ))}
            </div>

            {/* Date banner */}
            {sim.eligibilityDate && (
              <div className="flex items-center gap-3 p-3 rounded-xl border"
                style={{ background: "rgba(6,193,103,0.06)", borderColor: "rgba(6,193,103,0.22)" }}>
                <Calendar size={16} style={{ color: "var(--brand)", flexShrink: 0 }} />
                <div>
                  <div className="text-xs" style={{ color: "var(--txt-muted)" }}>Estimated eligibility date</div>
                  <div className="text-sm font-semibold text-white">{fmtDate(sim.eligibilityDate)}</div>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-xs" style={{ color: "var(--txt-muted)" }}>Time to goal</div>
                  <div className="text-sm font-semibold" style={{ color: "var(--brand)" }}>
                    {fmtDuration(sim.daysNeeded)}
                  </div>
                </div>
              </div>
            )}

            {/* Math note */}
            <p className="text-xs rounded-lg px-3 py-2 border"
              style={{ color: "var(--txt-muted)", background: "var(--surf-2)", borderColor: "var(--bdr)" }}>
              <strong className="text-white">How the math works:</strong>{" "}
              Formula: <code className="font-mono text-xs" style={{ color: "var(--brand)" }}>
                N = ({cancelled} × 100 / {effectiveTarget}) − 100 = {sim.tripsNeeded}
              </code>{" "}
              consecutive trips. Your rate after: {cancelled} / (100 + {sim.tripsNeeded}) = {sim.rateAfter.toFixed(2)}%.
              This is the worst-case estimate (assumes your cancels are the most recent in your window).
            </p>
          </div>
        )}

        {/* Already eligible */}
        {sim.alreadyEligible && (
          <div className="rounded-2xl p-5 border flex items-center gap-4"
            style={{ background: "rgba(6,193,103,0.07)", borderColor: "rgba(6,193,103,0.3)" }}
            data-testid="section-eligible">
            <CheckCircle2 size={32} style={{ color: "var(--brand)", flexShrink: 0 }} />
            <div>
              <p className="font-semibold text-white">You're already eligible!</p>
              <p className="text-sm mt-0.5" style={{ color: "var(--txt-muted)" }}>
                Your current rate of{" "}
                <strong style={{ color: "var(--brand)" }}>{sim.currentRate.toFixed(1)}%</strong>{" "}
                is at or below your {effectiveTarget}% target. Keep it up!
              </p>
            </div>
          </div>
        )}

        {/* Footer */}
        <p className="text-center text-xs pb-6" style={{ color: "var(--txt-faint)" }}>
          For estimation only. Not affiliated with Uber Technologies, Inc.
        </p>
      </main>
    </div>
  );
}
