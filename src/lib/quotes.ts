export interface Quote {
  text: string;
  author?: string;
}

export const QUOTES: Quote[] = [
  { text: 'You are what you repeatedly do. Excellence, then, is not an act but a habit.', author: 'Will Durant' },
  { text: 'The chains of habit are too light to be felt until they are too heavy to be broken.', author: 'Samuel Johnson' },
  { text: 'Between stimulus and response there is a space. In that space is our power to choose our response.', author: 'Viktor E. Frankl' },
  { text: 'Discipline is choosing between what you want now and what you want most.', author: 'Abraham Lincoln' },
  { text: 'First we make our habits, then our habits make us.', author: 'John Dryden' },
  { text: 'The man who moves a mountain begins by carrying away small stones.', author: 'Confucius' },
  { text: 'Every action you take is a vote for the type of person you wish to become.', author: 'James Clear' },
  { text: 'He who has a why to live can bear almost any how.', author: 'Friedrich Nietzsche' },
  { text: 'Fall seven times, stand up eight.', author: 'Japanese proverb' },
  { text: 'What you resist persists. What you accept, you can change.' },
  { text: 'One clean hour at a time. One clean day at a time. That is the whole secret.' },
  { text: 'Your future self is watching you right now through your memories.' },
  { text: 'The urge will pass whether you feed it or not. Starve it.' },
  { text: 'You are not starting over. You are starting from experience.' },
  { text: 'Strength is built in the quiet moments when nobody is watching.' },
  { text: 'Do not pray for an easy life; pray for the strength to endure a difficult one.', author: 'Bruce Lee' },
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'The best time to plant a tree was twenty years ago. The second best time is now.', author: 'Chinese proverb' },
];

/** Deterministic quote for the day, so it stays stable across re-renders. */
export function quoteOfDay(dayNumber: number): Quote {
  const index = ((dayNumber % QUOTES.length) + QUOTES.length) % QUOTES.length;
  return QUOTES[index];
}
