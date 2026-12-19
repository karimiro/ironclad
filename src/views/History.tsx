import { useMemo, useState } from 'react';
import { Activity, Flame, RotateCcw, Trophy, Undo2, TrendingUp } from 'lucide-react';
import { useTracker } from '../store';
import { PageHeader } from '../components/PageHeader';
import { ResetModal } from '../components/ResetModal';
import { formatFullDate, formatDayKey, formatDayKeyShort, parseDayKey } from '../lib/dates';
import { moodMeta, urgeLabel, urgeLevel } from '../lib/content';
import { buildHeatmap, formatLong, formatShort, getStats, type HeatDay } from '../lib/streak';

function heatTitle(day: HeatDay): string {
  if (day.isFuture) return 'Upcoming';
  const date = formatDayKey(day.key);
  if (day.status === 'relapse') return `${date} — reset logged`;
  if (day.status === 'checked') return `${date} — clean · checked in${day.mood ? ` (${moodMeta(day.mood).label.toLowerCase()})` : ''}`;
  if (day.status === 'clean') return `${date} — clean`;
  return `${date} — before your streak`;
}

function topTrigger(relapses: { trigger?: string }[]): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const r of relapses) {
    if (!r.trigger) continue;
    counts.set(r.trigger, (counts.get(r.trigger) ?? 0) + 1);
  }
  let best: { name: string; count: number } | null = null;
  for (const [name, count] of counts) {
    if (!best || count > best.count) best = { name, count };
  }
  return best;
}

export function History() {
  const data = useTracker((s) => s.data);
  const now = useTracker((s) => s.now);
  const undoLastRelapse = useTracker((s) => s.undoLastRelapse);
  const [resetOpen, setResetOpen] = useState(false);

  const stats = useMemo(() => getStats(data, now), [data, now]);
  const weeks = useMemo(() => buildHeatmap(data, now, 16), [data, now]);
  const lastRelapse = data.relapses[data.relapses.length - 1];
  const pastSegments = useMemo(() => stats.segments.filter((s) => !s.isCurrent).reverse(), [stats.segments]);
  const useTrigger = useMemo(() => topTrigger(data.relapses), [data.relapses]);

  const urgeSeries = useMemo(
    () =>
      [...data.journal]
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .slice(-14)
        .map((e) => ({ ...e, dayLabel: parseDayKey(e.date)?.getDate() ?? '' })),
    [data.journal],
  );
  const avgUrge = urgeSeries.length ? urgeSeries.reduce((sum, e) => sum + e.urge, 0) / urgeSeries.length : 0;

  return (
    <div className="view">
      <PageHeader
        eyebrow="Your journey"
        title="History & insights"
        subtitle="Every streak is part of your story. Watch the pattern change."
        actions={
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setResetOpen(true)}>
            <RotateCcw size={15} /> Log a reset
          </button>
        }
      />

      <section className="insight-grid" aria-label="Streak insights">
        <div className="card stat-card">
          <div className="stat-icon tone-rose"><RotateCcw size={19} /></div>
          <div className="stat-label">Resets</div>
          <div className="stat-value">{stats.resets}</div>
          <div className="stat-sub">{lastRelapse ? `Last on ${formatFullDate(lastRelapse.at)}` : 'No resets logged yet'}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-icon tone-sky"><Activity size={19} /></div>
          <div className="stat-label">Average streak</div>
          <div className="stat-value">{formatShort(stats.averageCompletedMs)}</div>
          <div className="stat-sub">
            {stats.resets > 0 ? `Across ${stats.resets} completed ${stats.resets === 1 ? 'streak' : 'streaks'}` : 'Your current streak so far'}
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-icon tone-amber"><TrendingUp size={19} /></div>
          <div className="stat-label">Top trigger</div>
          <div className="stat-value stat-value-text">{useTrigger ? useTrigger.name : '—'}</div>
          <div className="stat-sub">
            {useTrigger ? `Logged ${useTrigger.count} ${useTrigger.count === 1 ? 'time' : 'times'} on resets` : 'Add a trigger when you log a reset'}
          </div>
        </div>
      </section>

      <section className="card timeline-card" aria-label="Streak history">
        <div className="card-head">
          <div>
            <h2 className="card-title">Streak history</h2>
            <p className="card-sub">Each chapter made you stronger.</p>
          </div>
          <span className="pill pill-muted">{stats.segments.length} {stats.segments.length === 1 ? 'streak' : 'streaks'}</span>
        </div>

        <ol className="timeline">
          <li className="streak-item is-current">
            <span className="streak-marker"><Flame size={18} /></span>
            <div className="streak-body">
              <div className="streak-top">
                <div>
                  <div className="streak-title">
                    Current streak
                    {stats.bestIsCurrent && stats.currentMs > 0 && (
                      <span className="pill pill-amber"><Trophy size={12} /> Personal best</span>
                    )}
                  </div>
                  <div className="streak-meta">Started {formatFullDate(data.startedAt)} · running now</div>
                </div>
                <div className="streak-duration">{formatLong(stats.currentMs)}</div>
              </div>
              <div className="streak-bar" aria-hidden="true">
                <div
                  className="streak-bar-fill is-current"
                  style={{ width: `${Math.max((stats.currentMs / Math.max(stats.bestMs, 1)) * 100, 2)}%` }}
                />
              </div>
            </div>
          </li>

          {pastSegments.map((seg) => {
            const isLatest = seg.id === lastRelapse?.id;
            return (
              <li className="streak-item" key={seg.id}>
                <span className="streak-marker streak-marker-past">{seg.index}</span>
                <div className="streak-body">
                  <div className="streak-top">
                    <div>
                      <div className="streak-title">Streak #{seg.index}</div>
                      <div className="streak-meta">
                        {formatFullDate(seg.startedAt)} → {seg.endedAt ? formatFullDate(seg.endedAt) : ''}
                      </div>
                    </div>
                    <div className="streak-duration streak-duration-past">{formatLong(seg.durationMs)}</div>
                  </div>
                  <div className="streak-bar" aria-hidden="true">
                    <div
                      className="streak-bar-fill"
                      style={{ width: `${Math.max((seg.durationMs / Math.max(stats.bestMs, 1)) * 100, 2)}%` }}
                    />
                  </div>
                  {(seg.relapse?.trigger || seg.relapse?.note) && (
                    <div className="streak-extra">
                      {seg.relapse?.trigger && <span className="pill pill-muted">{seg.relapse.trigger}</span>}
                      {seg.relapse?.note && <p className="streak-note">{seg.relapse.note}</p>}
                    </div>
                  )}
                  {isLatest && (
                    <button type="button" className="btn btn-quiet btn-sm streak-undo" onClick={undoLastRelapse}>
                      <Undo2 size={14} /> Undo this reset — restore the streak
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="history-grid">
        <div className="card heatmap-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Clean day map</h2>
              <p className="card-sub">The last 16 weeks — every square is a day won.</p>
            </div>
          </div>

          <div className="heatmap-scroll">
            <div className="heatmap">
              <div className="heatmap-weekdays" aria-hidden="true">
                <span className="heat-month-spacer" />
                <span>Mon</span>
                <span />
                <span>Wed</span>
                <span />
                <span>Fri</span>
                <span />
                <span />
              </div>
              <div className="heatmap-weeks" role="img" aria-label="Heatmap of clean days, check-ins and resets over the last 16 weeks">
                {weeks.map((week, wi) => (
                  <div className="heatmap-col" key={wi}>
                    <span className="heatmap-month">{week.label ?? ''}</span>
                    {week.days.map((day) => (
                      <span
                        key={day.key}
                        className={`heat-cell heat-${day.status} ${day.isToday ? 'is-today' : ''} ${day.isFuture ? 'is-future' : ''}`}
                        title={heatTitle(day)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="heatmap-legend">
            <span><i className="heat-cell heat-outside" /> Not tracked</span>
            <span><i className="heat-cell heat-clean" /> Clean</span>
            <span><i className="heat-cell heat-checked" /> Checked in</span>
            <span><i className="heat-cell heat-relapse" /> Reset</span>
          </div>
        </div>

        <div className="card urge-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Urge pattern</h2>
              <p className="card-sub">Your last {urgeSeries.length || 14} check-ins, oldest to newest.</p>
            </div>
            {urgeSeries.length > 0 && (
              <span className="pill pill-muted">Avg {avgUrge.toFixed(1)}/10</span>
            )}
          </div>

          {urgeSeries.length === 0 ? (
            <div className="empty empty-inline">
              <div className="empty-icon"><Activity size={22} /></div>
              <h3 className="empty-title">No urge data yet</h3>
              <p className="empty-text">Check in from the Journal and your urge levels will show up here as a chart.</p>
            </div>
          ) : (
            <>
              <div className="urge-chart" role="img" aria-label={`Urge levels for the last ${urgeSeries.length} check-ins`}>
                {urgeSeries.map((e) => (
                  <div
                    className="urge-col"
                    key={e.id}
                    title={`${formatDayKeyShort(e.date)} · urge ${e.urge}/10 (${urgeLabel(e.urge)})`}
                  >
                    <div className="urge-track">
                      <div
                        className={`urge-fill urge-${urgeLevel(e.urge)}`}
                        style={{ height: `${Math.max(e.urge * 10, 4)}%` }}
                      />
                    </div>
                    <span className="urge-day">{e.dayLabel}</span>
                  </div>
                ))}
              </div>
              <p className="hint">Lower bars mean urges are losing their grip. Watch the trend, not a single day.</p>
            </>
          )}
        </div>
      </section>

      <ResetModal open={resetOpen} onClose={() => setResetOpen(false)} />
    </div>
  );
}
