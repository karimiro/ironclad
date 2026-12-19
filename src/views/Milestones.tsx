import { useMemo } from 'react';
import {
  CalendarCheck,
  CircleCheck,
  Crown,
  Flame,
  Footprints,
  Gem,
  Lock,
  Medal,
  Sparkles,
  Sprout,
  Star,
  Sun,
  TrendingUp,
  Trophy,
  Zap,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { useTracker } from '../store';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { MILESTONES, getBadgeStatuses } from '../lib/milestones';
import { formatFullDate } from '../lib/dates';
import { dayWord, formatRemaining } from '../lib/streak';

const ICONS: Record<string, LucideIcon> = {
  footprints: Footprints,
  'trending-up': TrendingUp,
  flame: Flame,
  zap: Zap,
  sprout: Sprout,
  'calendar-check': CalendarCheck,
  shield: Shield,
  gem: Gem,
  trophy: Trophy,
  medal: Medal,
  crown: Crown,
  star: Star,
  sparkles: Sparkles,
  sun: Sun,
};

export function Milestones() {
  const data = useTracker((s) => s.data);
  const now = useTracker((s) => s.now);

  const badges = useMemo(() => getBadgeStatuses(data, now), [data, now]);
  const earned = badges.filter((b) => b.earned);
  const nextUp = badges.find((b) => !b.earned);
  const overall = earned.length / MILESTONES.length;

  return (
    <div className="view">
      <PageHeader
        eyebrow="Achievements"
        title="Milestones"
        subtitle="Recovery happens one day at a time. Here's what you've already earned."
      />

      <section className="card milestone-summary">
        <div className="milestone-summary-main">
          <div className="eyebrow"><Trophy size={14} /> Milestone collection</div>
          <h2 className="milestone-summary-title">
            <span className="grad-text">{earned.length}</span> of {MILESTONES.length} badges unlocked
          </h2>
          <div className="progress progress-lg" role="progressbar" aria-label="Badges unlocked" aria-valuemin={0} aria-valuemax={MILESTONES.length} aria-valuenow={earned.length}>
            <div className="progress-fill" style={{ width: `${Math.max(overall * 100, 1.5)}%` }} />
          </div>
          <p className="milestone-summary-next">
            {nextUp ? (
              <>
                <Lock size={14} /> Next up: <strong>{nextUp.milestone.title}</strong> — {nextUp.milestone.days} {dayWord(nextUp.milestone.days)} ·{' '}
                {formatRemaining(nextUp.remainingMs)} to go
              </>
            ) : (
              <>
                <Sparkles size={14} /> You've unlocked every milestone. Absolute legend.
              </>
            )}
          </p>
        </div>
        <div className="milestone-summary-ring">
          <ProgressRing progress={overall} size={148} stroke={11} label={`${earned.length} of ${MILESTONES.length} badges unlocked`}>
            <div className="ring-pct ring-pct-sm">{Math.round(overall * 100)}%</div>
            <div className="ring-caption">complete</div>
          </ProgressRing>
        </div>
      </section>

      <section className="badge-grid" aria-label="All milestones">
        {badges.map(({ milestone, earned: isEarned, earnedAt, progress, remainingMs }) => {
          const Icon = ICONS[milestone.icon] ?? Trophy;
          return (
            <article className={`card badge-card ${isEarned ? 'is-earned' : 'is-locked'}`} key={milestone.id}>
              <div className="badge-top">
                <div className="badge-icon">
                  <Icon size={24} />
                </div>
                <span className="badge-days">{milestone.days} {dayWord(milestone.days)}</span>
              </div>
              <h3 className="badge-title">{milestone.title}</h3>
              <p className="badge-desc">{milestone.description}</p>
              <div className="badge-foot">
                {isEarned && earnedAt !== null ? (
                  <div className="badge-earned">
                    <CircleCheck size={16} /> Unlocked {formatFullDate(earnedAt)}
                  </div>
                ) : (
                  <>
                    <div className="badge-progress-row">
                      <span>{formatRemaining(remainingMs)} to go</span>
                      <span>{Math.floor(progress * 100)}%</span>
                    </div>
                    <div className="progress progress-sm">
                      <div className="progress-fill progress-fill-muted" style={{ width: `${Math.max(progress * 100, 1.5)}%` }} />
                    </div>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
