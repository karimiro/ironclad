import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Flame,
  Heart,
  Hourglass,
  NotebookPen,
  Quote as QuoteIcon,
  RefreshCw,
  RotateCcw,
  Target,
  Trophy,
} from 'lucide-react';
import { useTracker } from '../store';
import type { Route } from '../lib/types';
import { getNextMilestone } from '../lib/milestones';
import { DAY_MS, HOUR_MS, dayWord, formatPercent, formatRemaining, formatShort, getStats, pad2, splitTime } from '../lib/streak';
import { formatDateTime, formatDayKey, formatFullDate, todayKey } from '../lib/dates';
import { MOODS, moodMeta, urgeLabel, urgeLevel } from '../lib/content';
import { QUOTES } from '../lib/quotes';
import { ProgressRing } from '../components/ProgressRing';
import { ResetModal } from '../components/ResetModal';
import { PageHeader } from '../components/PageHeader';

interface DashboardProps {
  navigate: (route: Route) => void;
}

function cheer(elapsedMs: number): string {
  const days = Math.floor(elapsedMs / DAY_MS);
  if (days < 1) {
    return elapsedMs < HOUR_MS
      ? 'The first hour is the hardest. You’ve already started.'
      : 'Every hour counts. Keep riding this wave.';
  }
  if (days < 3) return 'The first days are the hardest — and you’re doing them.';
  if (days < 7) return 'Momentum is building. Protect it.';
  if (days < 14) return 'One week strong. Your brain is already noticing.';
  if (days < 30) return 'You’re proving something to yourself every single day.';
  if (days < 90) return 'Discipline looks good on you. Keep going.';
  return 'You’re building a life you don’t need to escape from.';
}

function greeting(now: number): string {
  const hour = new Date(now).getHours();
  if (hour < 5) return 'Still up?';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function Dashboard({ navigate }: DashboardProps) {
  const data = useTracker((s) => s.data);
  const now = useTracker((s) => s.now);
  const saveJournal = useTracker((s) => s.saveJournal);
  const showToast = useTracker((s) => s.showToast);
  const [resetOpen, setResetOpen] = useState(false);
  const [quoteOffset, setQuoteOffset] = useState(0);

  const stats = useMemo(() => getStats(data, now), [data, now]);
  const next = useMemo(() => getNextMilestone(stats.currentMs), [stats.currentMs]);
  const time = splitTime(stats.currentMs);
  const today = todayKey(now);
  const entry = data.journal.find((e) => e.date === today);
  const lastRelapse = data.relapses[data.relapses.length - 1];
  const topReason = data.reasons.find((r) => r.trim().length > 0);

  const baseQuote = Math.floor(now / DAY_MS);
  const quote = QUOTES[(((baseQuote + quoteOffset) % QUOTES.length) + QUOTES.length) % QUOTES.length];
  const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(now);

  const quickCheckIn = (mood: number) => {
    saveJournal({ date: today, mood, urge: 0, triggers: [], note: '' });
    const meta = moodMeta(mood);
    showToast(`Checked in — feeling ${meta.label.toLowerCase()}. Add details in your journal any time.`, { tone: 'success' });
  };

  const statCards = [
    {
      icon: Trophy,
      label: 'Best streak',
      value: formatShort(stats.bestMs),
      sub: stats.bestIsCurrent ? 'Right now — keep it going' : `Started ${formatFullDate(stats.bestStartedAt)}`,
      tone: 'amber',
    },
    {
      icon: Flame,
      label: 'Total clean time',
      value: formatShort(stats.totalCleanMs),
      sub: `Across ${stats.segments.length} ${stats.segments.length === 1 ? 'streak' : 'streaks'}`,
      tone: 'emerald',
    },
    {
      icon: Target,
      label: 'Clean rate',
      value: formatPercent(stats.cleanRate),
      sub: `Since ${formatFullDate(stats.firstStartedAt)}`,
      tone: 'sky',
    },
    {
      icon: RotateCcw,
      label: 'Resets',
      value: String(stats.resets),
      sub: lastRelapse ? `Last on ${formatFullDate(lastRelapse.at)}` : 'None. Unbroken.',
      tone: 'rose',
    },
  ];

  return (
    <div className="view">
      <PageHeader
        eyebrow={dayLabel}
        title={`${greeting(now)}${data.settings.name ? `, ${data.settings.name}` : ''}`}
        subtitle="Here's how your streak is holding up."
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('journal')}>
            <NotebookPen size={15} /> Journal
          </button>
        }
      />

      <section className="card hero" aria-label="Current streak">
        <div className="hero-main">
          <div className="eyebrow">
            <span className="live-dot" aria-hidden="true" /> Current streak
          </div>

          <div
            className="timer"
            role="timer"
            aria-label={`Clean for ${time.days} ${dayWord(time.days)}, ${time.hours} hours, ${time.minutes} minutes, ${time.seconds} seconds`}
          >
            <div className="timer-block">
              <span className="timer-num timer-num-days">{time.days}</span>
              <span className="timer-label">{dayWord(time.days)}</span>
            </div>
            <span className="timer-sep" aria-hidden="true">:</span>
            <div className="timer-block">
              <span className="timer-num">{pad2(time.hours)}</span>
              <span className="timer-label">hrs</span>
            </div>
            <span className="timer-sep" aria-hidden="true">:</span>
            <div className="timer-block">
              <span className="timer-num">{pad2(time.minutes)}</span>
              <span className="timer-label">min</span>
            </div>
            <span className="timer-sep" aria-hidden="true">:</span>
            <div className="timer-block">
              <span className="timer-num">{pad2(time.seconds)}</span>
              <span className="timer-label">sec</span>
            </div>
          </div>

          <div className="hero-meta">
            <Calendar size={14} /> Started {formatDateTime(data.startedAt)}
          </div>

          <div className="hero-next">
            <div className="hero-next-row">
              <div>
                <div className="hero-next-label">Next milestone</div>
                <div className="hero-next-title">
                  {next.next ? `${next.next.title} · ${next.next.days} ${dayWord(next.next.days)}` : 'Every milestone unlocked'}
                </div>
              </div>
              <div className="hero-next-remaining">
                {next.next ? (
                  <>
                    <Hourglass size={13} /> {formatRemaining(next.remainingMs)} to go
                  </>
                ) : (
                  <>
                    <Trophy size={14} /> Legend status
                  </>
                )}
              </div>
            </div>
            <div
              className="progress"
              role="progressbar"
              aria-label="Progress to next milestone"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(next.progress * 100)}
            >
              <div className="progress-fill" style={{ width: `${Math.max(next.progress * 100, 1.5)}%` }} />
            </div>
          </div>

          <div className="hero-foot">
            <span className="hero-cheer">{cheer(stats.currentMs)}</span>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setResetOpen(true)}>
              <RotateCcw size={14} /> I slipped — reset
            </button>
          </div>
        </div>

        <div className="hero-ring">
          <ProgressRing progress={next.progress} size={222} stroke={14} label={`Day ${time.days}, ${Math.round(next.progress * 100)}% toward next milestone`}>
            <div className="ring-pct">{Math.floor(next.progress * 100)}%</div>
            <div className="ring-caption">{next.next ? `to ${next.next.title}` : 'All milestones done'}</div>
            <div className="ring-day">Day {time.days}</div>
          </ProgressRing>
        </div>
      </section>

      <section className="stats-grid" aria-label="Streak statistics">
        {statCards.map((card) => (
          <div className="card stat-card" key={card.label}>
            <div className={`stat-icon tone-${card.tone}`}>
              <card.icon size={19} />
            </div>
            <div className="stat-label">{card.label}</div>
            <div className="stat-value">{card.value}</div>
            <div className="stat-sub">{card.sub}</div>
          </div>
        ))}
      </section>

      <section className="dash-grid">
        <div className="card checkin-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Today's check-in</h2>
              <p className="card-sub">{formatDayKey(today)}</p>
            </div>
            {entry && (
              <span className="pill pill-success">
                <Check size={13} /> Done
              </span>
            )}
          </div>

          {entry ? (
            <div className="checkin-done">
              <div className="checkin-mood">
                <span className="checkin-emoji" aria-hidden="true">{moodMeta(entry.mood).emoji}</span>
                <div>
                  <div className="checkin-mood-label">Feeling {moodMeta(entry.mood).label.toLowerCase()}</div>
                  <div className="checkin-mood-sub">
                    Urge level {entry.urge}/10 · {urgeLabel(entry.urge)}
                  </div>
                </div>
              </div>
              <div className="urge-bar" aria-hidden="true">
                <div className={`urge-bar-fill urge-${urgeLevel(entry.urge)}`} style={{ width: `${Math.max(entry.urge * 10, 2)}%` }} />
              </div>
              {entry.triggers.length > 0 && (
                <div className="chip-row chip-row-tight">
                  {entry.triggers.map((t) => (
                    <span className="pill pill-muted" key={t}>{t}</span>
                  ))}
                </div>
              )}
              {entry.note && <p className="checkin-note">“{entry.note}”</p>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('journal')}>
                Edit today's entry <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <div className="checkin-quick">
              <p className="muted">How are you feeling right now?</p>
              <div className="mood-quick" role="group" aria-label="Quick mood check-in">
                {MOODS.map((m) => (
                  <button key={m.value} type="button" className="mood-btn" onClick={() => quickCheckIn(m.value)}>
                    <span className="mood-emoji" aria-hidden="true">{m.emoji}</span>
                    <span className="mood-label">{m.label}</span>
                  </button>
                ))}
              </div>
              <p className="hint">One tap checks you in. You can add your urge level, triggers and notes in the Journal.</p>
            </div>
          )}
        </div>

        <div className="card quote-card">
          <div className="card-head">
            <h2 className="card-title">Daily fuel</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setQuoteOffset((o) => o + 1)}
              aria-label="Show another quote"
              title="Another quote"
            >
              <RefreshCw size={16} />
            </button>
          </div>
          <QuoteIcon size={26} className="quote-mark" aria-hidden="true" />
          <blockquote className="quote-text">{quote.text}</blockquote>
          {quote.author && <cite className="quote-author">— {quote.author}</cite>}

          <div className="why-box">
            <div className="why-head">
              <span className="why-title"><Heart size={14} /> Your why</span>
              <button type="button" className="link-btn" onClick={() => navigate('toolkit')}>
                {topReason ? 'Edit' : 'Add'}
              </button>
            </div>
            <p className="why-text">{topReason ?? 'Write down the reasons that matter most to you — they’ll be here when an urge hits.'}</p>
          </div>
        </div>
      </section>

      <ResetModal open={resetOpen} onClose={() => setResetOpen(false)} />
    </div>
  );
}
