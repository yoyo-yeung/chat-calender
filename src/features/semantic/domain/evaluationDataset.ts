import type { CalendarEvent, Category } from '../../calendar/domain/event';

function event(
  id: string,
  title: string,
  description: string,
  category: Category,
  tags: string[],
  day: number,
): CalendarEvent {
  const date = `2026-12-${String(day).padStart(2, '0')}`;
  return {
    id,
    title,
    description,
    category,
    tags,
    allDay: false,
    start: date + 'T10:00:00Z',
    end: date + 'T11:00:00Z',
  };
}

// Hand-labelled synthetic examples, independent of any user's calendar data.
export const evaluationEvents: CalendarEvent[] = [
  event(
    'interview',
    'Technical interview',
    'Practice answering software engineering questions.',
    'work',
    ['job'],
    19,
  ),
  event(
    'coding',
    'Coding practice',
    'Solve programming exercises and algorithms.',
    'study',
    ['software'],
    20,
  ),
  event(
    'networking',
    'Developer networking meetup',
    'Meet local engineers and discuss professional opportunities.',
    'work',
    ['networking'],
    21,
  ),
  event(
    'cv',
    'Update CV',
    'Revise my résumé and portfolio before applying for jobs.',
    'work',
    ['applications'],
    22,
  ),
  event(
    'gym',
    'Strength training',
    'Lift weights at the gym.',
    'health',
    ['fitness'],
    19,
  ),
  event(
    'swim',
    'Swimming session',
    'Swim laps for cardiovascular fitness.',
    'health',
    ['exercise'],
    21,
  ),
  event(
    'dentist',
    'Dental check-up',
    'Routine appointment at the dentist.',
    'health',
    ['appointment'],
    23,
  ),
  event(
    'groceries',
    'Grocery shopping',
    'Buy ingredients for dinner.',
    'personal',
    ['errands'],
    20,
  ),
  event(
    'meal',
    'Meal preparation',
    'Cook lunches and freeze portions for the week.',
    'personal',
    ['cooking'],
    22,
  ),
  event(
    'language',
    'Spanish conversation class',
    'Practise speaking Spanish with classmates.',
    'study',
    ['language'],
    21,
  ),
  event(
    'museum',
    'Visit art museum',
    'Explore paintings and exhibitions with a friend.',
    'personal',
    ['arts'],
    23,
  ),
  event(
    'budget',
    'Monthly budget review',
    'Review bills, savings and household spending.',
    'personal',
    ['finance'],
    24,
  ),
];

export const evaluationQueries = [
  {
    query: 'career development',
    relevantIds: ['interview', 'coding', 'networking', 'cv'],
  },
  { query: 'physical exercise and workouts', relevantIds: ['gym', 'swim'] },
  { query: 'food planning and cooking', relevantIds: ['groceries', 'meal'] },
  { query: 'personal finances and expenses', relevantIds: ['budget'] },
  { query: 'learning a foreign language', relevantIds: ['language'] },
];
