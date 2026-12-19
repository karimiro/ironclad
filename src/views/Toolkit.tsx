import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleCheck,
  Dumbbell,
  GlassWater,
  Heart,
  LifeBuoy,
  MessageCircle,
  Pause,
  PersonStanding,
  Play,
  Plus,
  RotateCcw,
  ShowerHead,
  Sparkles,
  Timer,
  Wind,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTracker } from '../store';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { DISTRACTIONS, GROUNDING_STEPS, TIPS } from '../lib/content';
import { REASON_MAX, REASONS_MAX } from '../lib/model';
import { pad2, splitTime } from '../lib/streak';

/* ------------------------------------------------------------------ */
/*  Box breathing                                                      */
/* ------------------------------------------------------------------ */

const PHASES = [
  { label: 'Breathe in', hint: 'Slowly through your nose' },
  { label: 'Hold', hint: 'Keep your shoulders relaxed' },
  { label: 'Breathe out', hint: 'Slowly through your mouth' },
  { label: 'Hold', hint: 'Stay calm and still' },
] as const;

function BreathingCard() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0); // seconds of practice

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setElapsed((e) => e + 0.1), 100);
    return () => window.clearInterval(id);
  }, [running]);

  const whole = Math.floor(elapsed + 1e-6);
  const phaseIndex = Math.floor((whole % 16) / 4);
  const secondsLeft = 4 - (whole % 4);
  const phase = PHASES[phaseIndex];
  const cycles = Math.max(0, Math.floor(whole / 16));
  const started = elapsed > 0;
  const active = running || started;

  const reset = () => {
    setRunning(false);
    setElapsed(0);
  };

  return (
    <section className="card tool-card breath-card" aria-label="Box breathing exercise">
      <div className="card-head">
        <div>
          <h2 className="card-title">Box breathing</h2>
          <p className="card-sub">4 in · 4 hold · 4 out · 4 hold</p>
        </div>
        <div className="tool-icon"><Wind size={18} /></div>
      </div>

      <div className="breath-stage">
        <div className="breath-ring" aria-hidden="true" />
        <div
          className={`breath-orb ${active ? 'is-active' : ''}`}
          style={{ animationPlayState: running ? 'running' : 'paused' }}
          role="timer"
          aria-label={started || running ? `${phase.label}, ${secondsLeft} seconds` : 'Box breathing ready'}
        >
          <div className="breath-orb-inner">
            <span className="breath-phase">{!started && !running ? 'Ready?' : phase.label}</span>
            <span className={`breath-count ${!started && !running ? 'is-idle' : ''}`}>{!started && !running ? '4 · 4 · 4 · 4' : secondsLeft}</span>
          </div>
        </div>
      </div>

      <p className="breath-hint">
        {!started && !running
          ? 'Follow the circle. Let your shoulders drop and your jaw soften.'
          : `${phase.label} — ${phase.hint.toLowerCase()}.`}
      </p>

      <div className="tool-actions">
        <button type="button" className="btn btn-primary" onClick={() => setRunning((r) => !r)}>
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? 'Pause' : started ? 'Resume' : 'Start breathing'}
        </button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={reset} aria-label="Reset breathing exercise" title="Reset">
          <RotateCcw size={16} />
        </button>
        <span className="tool-meta">{cycles} {cycles === 1 ? 'cycle' : 'cycles'} completed</span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Urge surf timer                                                    */
/* ------------------------------------------------------------------ */

const PRESETS = [5, 10, 15];

function UrgeTimerCard() {
  const [minutes, setMinutes] = useState(5);
  const [remainingMs, setRemainingMs] = useState(5 * 60_000);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endAtRef = useRef(0);
  const totalMs = minutes * 60_000;

  useEffect(() => {
    if (!running) return;
    const update = () => {
      const left = Math.max(0, endAtRef.current - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        setRunning(false);
        setDone(true);
      }
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [running]);

  const choose = (m: number) => {
    setMinutes(m);
    setRemainingMs(m * 60_000);
    setRunning(false);
    setDone(false);
  };

  const toggle = () => {
    if (running) {
      setRemainingMs(Math.max(0, endAtRef.current - Date.now()));
      setRunning(false);
      return;
    }
    const startFrom = done || remainingMs <= 0 ? totalMs : remainingMs;
    if (done || remainingMs <= 0) {
      setRemainingMs(totalMs);
      setDone(false);
    }
    endAtRef.current = Date.now() + startFrom;
    setRunning(true);
  };

  const reset = () => {
    setRunning(false);
    setDone(false);
    setRemainingMs(totalMs);
  };

  const displayMs = done ? 0 : Math.ceil(remainingMs / 1000) * 1000;
  const time = splitTime(displayMs);
  const progress = done ? 1 : 1 - remainingMs / totalMs;
  const clock = `${pad2(time.minutes + time.hours * 60)}:${pad2(time.seconds)}`;

  return (
    <section className="card tool-card urge-timer-card" aria-label="Urge surf timer">
      <div className="card-head">
        <div>
          <h2 className="card-title">Urge surf timer</h2>
          <p className="card-sub">Ride the wave until it passes.</p>
        </div>
        <div className="tool-icon tool-icon-sky"><Timer size={18} /></div>
      </div>

      <div className="timer-stage">
        <ProgressRing
          progress={progress}
          size={164}
          stroke={11}
          tone={done ? 'accent' : 'sky'}
          label={done ? 'Urge surf complete' : `${clock} remaining`}
        >
          {done ? (
            <>
              <CircleCheck size={34} className="done-icon" />
              <div className="ring-caption">Complete</div>
            </>
          ) : (
            <>
              <div className="urge-clock">{clock}</div>
              <div className="ring-caption">{running ? 'riding the wave' : remainingMs < totalMs ? 'paused' : 'minutes : seconds'}</div>
            </>
          )}
        </ProgressRing>
      </div>

      <div className="preset-row" role="group" aria-label="Timer length">
        {PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            className={`preset ${minutes === m ? 'is-selected' : ''}`}
            aria-pressed={minutes === m}
            onClick={() => choose(m)}
          >
            {m} min
          </button>
        ))}
      </div>

      <p className="breath-hint">
        {done
          ? "You rode the wave. It peaked — and you're still here. Notice how you feel right now."
          : running
            ? 'Urges peak and pass. Stay with your breath until the timer ends.'
            : 'Urges usually peak and fade within 10–20 minutes. Start the timer and let it pass.'}
      </p>

      <div className="tool-actions">
        <button type="button" className={`btn ${running ? 'btn-ghost' : 'btn-primary'}`} onClick={toggle}>
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? 'Pause' : done ? 'Go again' : remainingMs < totalMs ? 'Resume' : 'Start timer'}
        </button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={reset} aria-label="Reset timer" title="Reset">
          <RotateCcw size={16} />
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  My reasons                                                         */
/* ------------------------------------------------------------------ */

function ReasonsCard() {
  const reasons = useTracker((s) => s.data.reasons);
  const setReasons = useTracker((s) => s.setReasons);

  const update = (index: number, value: string) => {
    const next = [...reasons];
    next[index] = value;
    setReasons(next);
  };
  const add = () => {
    if (reasons.length < REASONS_MAX) setReasons([...reasons, '']);
  };
  const remove = (index: number) => setReasons(reasons.filter((_, i) => i !== index));

  return (
    <section className="card tool-card reasons-card" aria-label="My reasons">
      <div className="card-head">
        <div>
          <h2 className="card-title">My reasons</h2>
          <p className="card-sub">Read these out loud when an urge shows up.</p>
        </div>
        <div className="tool-icon tool-icon-rose"><Heart size={18} /></div>
      </div>

      <div className="reasons-list">
        {reasons.map((reason, index) => (
          <div className="reason-row" key={index}>
            <span className="reason-num">{index + 1}</span>
            <input
              className="input reason-input"
              value={reason}
              maxLength={REASON_MAX}
              placeholder="e.g. I want to feel proud of myself tomorrow"
              aria-label={`Reason ${index + 1}`}
              onChange={(e) => update(index, e.target.value)}
            />
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              onClick={() => remove(index)}
              aria-label={`Remove reason ${index + 1}`}
              title="Remove"
            >
              <X size={15} />
            </button>
          </div>
        ))}
        {reasons.length === 0 && (
          <p className="hint">You haven't written any reasons yet. What are you really fighting for?</p>
        )}
      </div>

      <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={reasons.length >= REASONS_MAX}>
        <Plus size={15} /> Add a reason
      </button>
      <p className="hint">Saved automatically on this device.</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Quick distractions                                                 */
/* ------------------------------------------------------------------ */

const DIST_ICONS: Record<string, LucideIcon> = {
  pushups: Dumbbell,
  shower: ShowerHead,
  walk: PersonStanding,
  water: GlassWater,
  friend: MessageCircle,
  outside: Wind,
};

function DistractionsCard() {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const doneCount = DISTRACTIONS.filter((d) => done[d.id]).length;
  const allDone = doneCount === DISTRACTIONS.length;

  return (
    <section className="card tool-card distractions-card" aria-label="Quick distractions">
      <div className="card-head">
        <div>
          <h2 className="card-title">Break the spell</h2>
          <p className="card-sub">Do one thing right now to change your state.</p>
        </div>
        <span className="pill pill-muted">{doneCount}/{DISTRACTIONS.length} done</span>
      </div>

      <div className="distraction-list">
        {DISTRACTIONS.map((item) => {
          const Icon = DIST_ICONS[item.id] ?? Sparkles;
          const isDone = Boolean(done[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              className={`distraction ${isDone ? 'is-done' : ''}`}
              aria-pressed={isDone}
              onClick={() => setDone((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
            >
              <span className="dist-check">{isDone ? <Check size={14} /> : <Icon size={15} />}</span>
              <span className="dist-text">
                <span className="dist-label">{item.label}</span>
                <span className="dist-hint">{item.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {allDone && (
        <p className="all-done">
          <Sparkles size={15} /> You did all six. The urge is on its way out — keep going.
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Toolkit view                                                       */
/* ------------------------------------------------------------------ */

export function Toolkit() {
  const now = useTracker((s) => s.now);
  const tip = useMemo(() => TIPS[Math.floor(now / (10 * 60_000)) % TIPS.length], [now]);

  return (
    <div className="view">
      <PageHeader
        eyebrow="Emergency toolkit"
        title="Urge toolkit"
        subtitle="You're in the right place. You don't have to fight the urge — just don't act on it while it passes."
      />

      <section className="toolkit-intro">
        <div className="toolkit-intro-icon"><LifeBuoy size={22} /></div>
        <div>
          <div className="toolkit-intro-label">Remember</div>
          <p className="toolkit-intro-text">{tip}</p>
        </div>
      </section>

      <div className="toolkit-grid">
        <BreathingCard />
        <UrgeTimerCard />
        <ReasonsCard />
        <DistractionsCard />

        <section className="card tool-card grounding-card" aria-label="5-4-3-2-1 grounding">
          <div className="card-head">
            <div>
              <h2 className="card-title">5-4-3-2-1 grounding</h2>
              <p className="card-sub">Pull your attention out of the urge and into the room.</p>
            </div>
          </div>
          <ol className="grounding-list">
            {GROUNDING_STEPS.map((step) => (
              <li className="grounding-step" key={step.n}>
                <span className="grounding-num">{step.n}</span>
                <div>
                  <div className="grounding-title">{step.title}</div>
                  <div className="grounding-detail">{step.detail}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
