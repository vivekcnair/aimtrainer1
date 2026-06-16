import { useState, useEffect, useRef, useCallback } from "react";

const GAME_DURATION = 30;
const TARGET_SIZES = [24, 36, 48, 60];
const DEFAULT_ARENA_W = 680;
const DEFAULT_ARENA_H = 420;

function useGameLoop(active, onTick) {
  const rafRef = useRef(null);
  const lastRef = useRef(null);
  useEffect(() => {
    if (!active) { cancelAnimationFrame(rafRef.current); return; }
    const tick = (ts) => {
      if (lastRef.current == null) lastRef.current = ts;
      const dt = (ts - lastRef.current) / 1000;
      lastRef.current = ts;
      onTick(dt);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [active, onTick]);
}

function spawnTarget(width = DEFAULT_ARENA_W, height = DEFAULT_ARENA_H) {
  const r = TARGET_SIZES[Math.floor(Math.random() * TARGET_SIZES.length)] / 2;
  const pad = 8;
  return {
    id: Math.random(),
    x: pad + r + Math.random() * (width - 2 * (pad + r)),
    y: pad + r + Math.random() * (height - 2 * (pad + r)),
    r,
    born: performance.now(),
    lifespan: 1400 + Math.random() * 1200,
  };
}

function calcAccuracy(hits, misses) {
  const total = hits + misses;
  return total === 0 ? 100 : Math.round((hits / total) * 100);
}

function calcScore(hits, avgReaction) {
  if (hits === 0) return 0;
  const reactionBonus = Math.max(0, 1000 - avgReaction);
  return Math.round(hits * 100 + reactionBonus * hits * 0.1);
}

const RANKS = [
  { label: "Iron", min: 0 },
  { label: "Bronze", min: 500 },
  { label: "Silver", min: 1200 },
  { label: "Gold", min: 2500 },
  { label: "Platinum", min: 4500 },
  { label: "Diamond", min: 7000 },
];
function getRank(score) {
  let rank = RANKS[0];
  for (const r of RANKS) if (score >= r.min) rank = r;
  return rank.label;
}

const rankColors = {
  Iron: "#888780",
  Bronze: "#c07a3c",
  Silver: "#9fa6b0",
  Gold: "#c9a227",
  Platinum: "#1D9E75",
  Diamond: "#378ADD",
};

export default function AimTrainer() {
  const [phase, setPhase] = useState("idle"); 
  const [targets, setTargets] = useState([]);
  const [timeLeft, setTimeLeft] = useState(GAME_DURATION);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [reactionTimes, setReactionTimes] = useState([]);
  const [sparks, setSparks] = useState([]);
  const [highScore, setHighScore] = useState(0);
  const arenaRef = useRef(null);
  const [arenaSize, setArenaSize] = useState({ width: DEFAULT_ARENA_W, height: DEFAULT_ARENA_H });

  useEffect(() => {
    const updateArenaSize = () => {
      if (arenaRef.current) {
        setArenaSize({
          width: arenaRef.current.clientWidth,
          height: arenaRef.current.clientHeight,
        });
      }
    };

    updateArenaSize();
    window.addEventListener("resize", updateArenaSize);
    return () => window.removeEventListener("resize", updateArenaSize);
  }, []);

  const playing = phase === "playing";

  const addSpark = (x, y, hit) => {
    const id = Math.random();
    setSparks(s => [...s, { id, x, y, hit }]);
    setTimeout(() => setSparks(s => s.filter(p => p.id !== id)), 500);
  };

  const onTick = useCallback((dt) => {
    setTimeLeft(t => {
      const next = t - dt;
      if (next <= 0) {
        setPhase("results");
        return 0;
      }
      return next;
    });
    const now = performance.now();
    setTargets(prev => {
      const alive = prev.filter(t => now - t.born < t.lifespan);
      if (alive.length < 3) {
        return [...alive, spawnTarget(arenaSize.width, arenaSize.height)];
      }
      return alive;
    });
  }, [arenaSize.width, arenaSize.height]);

  useGameLoop(playing, onTick);

  useEffect(() => {
    if (phase === "results") {
      const score = calcScore(hits, reactionTimes.length ? reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length : 999);
      if (score > highScore) setHighScore(score);
    }
  }, [phase, hits, reactionTimes, highScore]);

  const startGame = () => {
    setTargets([spawnTarget(arenaSize.width, arenaSize.height), spawnTarget(arenaSize.width, arenaSize.height)]);
    setTimeLeft(GAME_DURATION);
    setHits(0);
    setMisses(0);
    setReactionTimes([]);
    setSparks([]);
    setPhase("playing");
  };

  const handleArenaClick = (e) => {
    if (!playing) return;
    const rect = arenaRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const now = performance.now();
    let hitTarget = null;
    setTargets(prev => {
      const next = prev.filter(t => {
        const dx = cx - t.x, dy = cy - t.y;
        if (dx * dx + dy * dy <= t.r * t.r) { hitTarget = t; return false; }
        return true;
      });
      if (hitTarget) {
        addSpark(cx, cy, true);
        setHits(h => h + 1);
        setReactionTimes(rt => [...rt, now - hitTarget.born]);
        if (next.length < 3) return [...next, spawnTarget(arenaSize.width, arenaSize.height)];
        return next;
      }
      addSpark(cx, cy, false);
      setMisses(m => m + 1);
      return prev;
    });
  };

  const avgReaction = reactionTimes.length
    ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length)
    : null;
  const score = calcScore(hits, avgReaction ?? 999);
  const accuracy = calcAccuracy(hits, misses);
  const rank = getRank(score);

  const timerPct = (timeLeft / GAME_DURATION) * 100;
  const timerColor = timeLeft > 10 ? "#1D9E75" : timeLeft > 5 ? "#EF9F27" : "#E24B4A";

  return (
    <div
    style={{
      fontFamily: "var(--font-sans)",
      padding: "1.5rem",
      userSelect: "none",
      width: "100vw",
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      boxSizing: "border-box",
    }}
  >
      <h2 className="sr-only">Aim Trainer Game</h2>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <span style={{ fontSize: 20, fontWeight: 500, color: "var(--color-text-primary)", letterSpacing: "-0.3px" }}>
            aim trainer
          </span>
          {highScore > 0 && (
            <span style={{ marginLeft: 12, fontSize: 13, color: "var(--color-text-secondary)" }}>
              best: {highScore.toLocaleString()}
            </span>
          )}
        </div>
        {playing && (
          <div style={{ display: "flex", gap: 24 }}>
            <Stat label="hits" value={hits} />
            <Stat label="accuracy" value={`${accuracy}%`} />
          </div>
        )}
      </div>

      {playing && (
        <div style={{ height: 3, background: "var(--color-background-secondary)", borderRadius: 2, marginBottom: "1rem", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${timerPct}%`, background: timerColor, transition: "width 0.1s linear, background 0.5s" }} />
        </div>
      )}

      <div
        ref={arenaRef}
        onClick={handleArenaClick}
        style={{
          position: "relative",
          width: "100%",
          height: "70vh",
          background: "var(--color-background-secondary)",
          border: "0.5px solid var(--color-border-tertiary)",
          borderRadius: "var(--border-radius-lg)",
          overflow: "hidden",
          cursor: playing ? "crosshair" : "default",
          boxSizing: "border-box",
        }}
      >
        {phase === "idle" && (
          <IdleScreen onStart={startGame} />
        )}

        {phase === "results" && (
          <ResultsScreen
            hits={hits}
            misses={misses}
            accuracy={accuracy}
            avgReaction={avgReaction}
            score={score}
            rank={rank}
            rankColor={rankColors[rank]}
            highScore={highScore}
            onRestart={startGame}
          />
        )}

        {playing && targets.map(t => (
          <Target key={t.id} target={t} />
        ))}

        {sparks.map(s => (
          <Spark key={s.id} x={s.x} y={s.y} hit={s.hit} />
        ))}

        {playing && (
          <div style={{
            position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)",
            fontSize: 22, fontWeight: 500, color: timerColor,
            background: "var(--color-background-primary)",
            border: "0.5px solid var(--color-border-tertiary)",
            borderRadius: "var(--border-radius-md)",
            padding: "2px 14px",
            minWidth: 54, textAlign: "center",
          }}>
            {Math.ceil(timeLeft)}
          </div>
        )}
      </div>

      {playing && (
        <p style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginTop: 8 }}>
          click the circles — smaller = more points
        </p>
      )}
    </div>
  );
}

function Target({ target }) {
  const [opacity, setOpacity] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOpacity(1));
    return () => cancelAnimationFrame(id);
  }, []);

  const age = performance.now() - target.born;
  const life = age / target.lifespan;
  const shrink = life > 0.7 ? 1 - (life - 0.7) / 0.3 * 0.3 : 1;
  const r = target.r * shrink;

  const isSmall = target.r <= 18;
  const fillColor = isSmall ? "#E24B4A" : target.r <= 30 ? "#EF9F27" : "#378ADD";
  const ringColor = isSmall ? "#F09595" : target.r <= 30 ? "#FAC775" : "#B5D4F4";

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        left: target.x - r,
        top: target.y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: "50%",
        background: fillColor,
        border: `3px solid ${ringColor}`,
        boxSizing: "border-box",
        opacity,
        transition: "opacity 0.1s",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div style={{
        width: r * 0.35,
        height: r * 0.35,
        borderRadius: "50%",
        background: "rgba(255,255,255,0.6)",
      }} />
    </div>
  );
}

function Spark({ x, y, hit }) {
  return (
    <div style={{
      position: "absolute",
      left: x - 8,
      top: y - 8,
      width: 16,
      height: 16,
      borderRadius: "50%",
      background: hit ? "rgba(29,158,117,0.6)" : "rgba(226,75,74,0.4)",
      animation: "spark 0.5s ease-out forwards",
      pointerEvents: "none",
    }}>
      <style>{`@keyframes spark{0%{transform:scale(0.5);opacity:1}100%{transform:scale(2.5);opacity:0}}`}</style>
    </div>
  );
}

function IdleScreen({ onStart }) {
  return (
    <div style={{
      position: "absolute", inset: 0, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", gap: 16,
    }}>
      <div style={{ fontSize: 48, lineHeight: 1 }}>🎯</div>
      <p style={{ fontSize: 15, color: "var(--color-text-secondary)", margin: 0, textAlign: "center", maxWidth: 280 }}>
        click targets as fast as you can. you have 30 seconds.
      </p>
      <button
        onClick={onStart}
        style={{
          marginTop: 8, padding: "10px 32px", fontSize: 15, fontWeight: 500,
          borderRadius: "var(--border-radius-md)", cursor: "pointer",
          background: "#378ADD", color: "#fff", border: "none",
          letterSpacing: "0.2px",
        }}
      >
        start
      </button>
    </div>
  );
}

function ResultsScreen({ hits, misses, accuracy, avgReaction, score, rank, rankColor, highScore, onRestart }) {
  const isNewBest = score >= highScore && hits > 0;
  return (
    <div style={{
      position: "absolute", inset: 0, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", gap: 0,
      background: "var(--color-background-secondary)",
    }}>
      <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 4 }}>
        {isNewBest ? "🏆 new best" : "results"}
      </div>
      <div style={{ fontSize: 44, fontWeight: 500, color: "var(--color-text-primary)", lineHeight: 1.1 }}>
        {score.toLocaleString()}
      </div>
      <div style={{ fontSize: 13, fontWeight: 500, color: rankColor, marginBottom: 20 }}>
        {rank}
      </div>

      <div style={{ display: "flex", gap: 20, marginBottom: 24 }}>
        <ResultStat label="hits" value={hits} />
        <ResultStat label="misses" value={misses} />
        <ResultStat label="accuracy" value={`${accuracy}%`} />
        {avgReaction && <ResultStat label="avg react" value={`${avgReaction}ms`} />}
      </div>

      <button
        onClick={onRestart}
        style={{
          padding: "9px 28px", fontSize: 14, fontWeight: 500,
          borderRadius: "var(--border-radius-md)", cursor: "pointer",
          background: "#378ADD", color: "#fff", border: "none",
        }}
      >
        play again
      </button>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: 18, fontWeight: 500, color: "var(--color-text-primary)", lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{label}</div>
    </div>
  );
}

function ResultStat({ label, value }) {
  return (
    <div style={{
      background: "var(--color-background-primary)",
      border: "0.5px solid var(--color-border-tertiary)",
      borderRadius: "var(--border-radius-md)",
      padding: "10px 18px",
      textAlign: "center",
      minWidth: 72,
    }}>
      <div style={{ fontSize: 20, fontWeight: 500, color: "var(--color-text-primary)" }}>{value}</div>
      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>{label}</div>
    </div>
  );
}
