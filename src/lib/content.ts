export const TRIGGERS = [
  'Boredom',
  'Stress',
  'Loneliness',
  'Late night',
  'Social media',
  'Fatigue',
  'Anxiety',
  'Alcohol',
  'Old habit / autopilot',
  'Other',
] as const;

export const MOODS: { value: number; emoji: string; label: string }[] = [
  { value: 1, emoji: '😞', label: 'Rough' },
  { value: 2, emoji: '😕', label: 'Low' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
];

export function moodMeta(value: number) {
  return MOODS.find((m) => m.value === value) ?? MOODS[2];
}

export function urgeLabel(value: number): string {
  if (value <= 0) return 'None';
  if (value <= 2) return 'Mild';
  if (value <= 4) return 'Noticeable';
  if (value <= 6) return 'Strong';
  if (value <= 8) return 'Very strong';
  return 'Extreme';
}

export type UrgeLevel = 'none' | 'low' | 'medium' | 'high' | 'extreme';

export function urgeLevel(value: number): UrgeLevel {
  if (value <= 0) return 'none';
  if (value <= 2) return 'low';
  if (value <= 5) return 'medium';
  if (value <= 7) return 'high';
  return 'extreme';
}

export function urgeColor(value: number): string {
  const level = urgeLevel(value);
  if (level === 'low') return 'var(--accent)';
  if (level === 'medium') return 'var(--warning)';
  if (level === 'high') return '#fb923c';
  if (level === 'extreme') return 'var(--danger)';
  return 'var(--text-3)';
}

export const DEFAULT_REASONS: string[] = [
  "Think about how proud I'll feel tomorrow.",
  'I want real confidence and a clear, focused mind.',
  "I'm done letting urges control my time and energy.",
  'I deserve real connections and real intimacy.',
];

export const DISTRACTIONS: { id: string; label: string; hint: string }[] = [
  { id: 'pushups', label: 'Do 20 push-ups', hint: 'Burn off the adrenaline' },
  { id: 'shower', label: 'Take a cold shower', hint: 'Reset your nervous system' },
  { id: 'walk', label: 'Go for a 10-minute walk', hint: 'Change your environment' },
  { id: 'water', label: 'Drink a glass of water', hint: 'Hydrate and slow down' },
  { id: 'friend', label: 'Text or call a friend', hint: 'Break the isolation' },
  { id: 'outside', label: 'Step outside and breathe', hint: 'Fresh air, 60 seconds' },
];

export const GROUNDING_STEPS: { n: number; title: string; detail: string }[] = [
  { n: 5, title: 'things you can see', detail: 'Name them out loud or in your head.' },
  { n: 4, title: 'things you can touch', detail: 'Notice texture and temperature.' },
  { n: 3, title: 'things you can hear', detail: 'Listen past the noise around you.' },
  { n: 2, title: 'things you can smell', detail: 'Take a slow breath through your nose.' },
  { n: 1, title: 'thing you can taste', detail: 'Take a sip of water or notice your mouth.' },
];

export const TIPS: string[] = [
  'Urges are like waves: they build, they peak, and they always pass — usually within 10–20 minutes.',
  'You do not have to fight the urge. Just don’t act on it. Let it rise and fall while you breathe.',
  'Change your surroundings. Stand up, walk to another room, or step outside.',
  'The urge is not an emergency. It is a sensation, and sensations pass.',
  'Progress is not lost in a moment. Every streak teaches your brain a new pattern.',
];
