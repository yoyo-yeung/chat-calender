import { categorySchema, type Category } from '../../calendar/domain/event';
import { extractDate, extractDuration, type DateSelection } from './dates';

export type Intent =
  | 'create'
  | 'update'
  | 'delete'
  | 'retrieve'
  | 'search'
  | 'summary'
  | 'conflicts'
  | 'free'
  | 'unsupported';

export interface Target {
  title: string;
  when?: DateSelection;
  id?: string;
}

export type Draft =
  | {
      intent: 'create';
      title: string;
      when?: DateSelection;
      allDay: boolean;
      duration?: number;
      category: Category;
    }
  | {
      intent: 'update';
      target: Target;
      when?: DateSelection;
      duration?: number;
      rename: boolean;
      title?: string;
    }
  | { intent: 'delete'; target: Target }
  | {
      intent: 'retrieve' | 'summary' | 'conflicts' | 'free';
      when?: DateSelection;
      duration?: number;
    }
  | {
      intent: 'search';
      keyword: string;
      semantic?: boolean;
      category?: Category;
      when?: DateSelection;
    };

function normalize(text: string) {
  return text
    .trim()
    .replace(/^(?:please\s+|(?:can|could|would) you\s+)+/i, '')
    .replace(/[.?!]+$/, '')
    .trim();
}

export function classifyIntent(text: string): Intent {
  const input = normalize(text);
  if (
    /\b(?:and then|(?:and|then|also|plus)\s+(?:please\s+)?(?:add|schedule|create|book|delete|remove|move|reschedule|change|update|rename|cancel))\b|[;\n]|[.!?]\s*(?:add|schedule|create|delete|remove|move|update|rename|cancel)\b/i.test(
      input,
    ) ||
    /^(?:do not|don't|never|not)\b/i.test(input)
  )
    return 'unsupported';
  if (/^(?:add|schedule|create|book)\b/i.test(input)) return 'create';
  if (/^(?:move|reschedule|update|change|rename)\b/i.test(input))
    return 'update';
  if (/^(?:delete|remove|cancel)\b/i.test(input)) return 'delete';
  if (
    /^(?:semantic search\b|(?:find|search(?: for)?|look for)\b.*\b(?:events?|appointments?)\s+(?:related to|similar to|about)\b)/i.test(
      input,
    )
  )
    return 'search';
  if (
    /^(?:when (?:am i|will i be) (?:free|available)|(?:find|show|list|check)\b.*\b(?:free (?:time|slots?)|available (?:time|slots?)|availability|free\b.*\bslots?|available\b.*\bslots?)|(?:am i|is there)\b.*\b(?:free|available)|(?:my )?availability\b)/i.test(
      input,
    )
  )
    return 'free';
  if (
    /^(?:check|detect|show|find|list|are there|do i have|am i)\b.*\b(?:conflicts?|overlaps?|overlapping|double[ -]booked)\b/i.test(
      input,
    ) ||
    /^conflicts?\b/i.test(input)
  )
    return 'conflicts';
  if (
    /^(?:summari[sz]e|summary|give me (?:a )?summary|overview|how many events)\b/i.test(
      input,
    )
  )
    return 'summary';
  if (
    /^(?:find|search(?: for)?|look for|semantic search(?: for)?)\b/i.test(input)
  )
    return 'search';
  if (
    /^(?:what (?:events|appointments|meetings|do i have)|which (?:events|appointments|meetings)|what(?:'s| is) (?:scheduled|on (?:my|the) (?:calendar|schedule)|my (?:schedule|calendar))|(?:show|list|get|retrieve)\b.*\b(?:events?|appointments?|meetings?|schedule|calendar)|events)\b/i.test(
      input,
    )
  )
    return 'retrieve';
  return 'unsupported';
}

export function cleanTitle(text: string): string {
  return text
    .trim()
    .replace(/^(?:(?:my|the|a|an|event called)\s+)+/i, '')
    .replace(/\b(?:on|at|from|for|to|in)\s*$/i, '')
    .replace(/^[,:\s]+|[,:\s.?!]+$/g, '')
    .trim();
}

function categoryFrom(text: string): {
  category?: Category;
  remainder: string;
} {
  const match =
    /\b(?:(?:in\s+(?:the\s+)?)?category\s+(personal|work|health|study|other)|(?:in\s+(?:the\s+)?)?(personal|work|health|study|other)\s+category)\b/i.exec(
      text,
    );
  if (match)
    return {
      category: categorySchema.parse((match[1] ?? match[2]).toLowerCase()),
      remainder:
        text.slice(0, match.index) + text.slice(match.index + match[0].length),
    };
  return { remainder: text };
}

export function parseTarget(text: string, now: Date): Target {
  const { when, remainder } = extractDate(text, now);
  return { title: cleanTitle(remainder), when };
}

export function parseDraft(input: string, now: Date): Draft | null {
  const text = normalize(input);
  const intent = classifyIntent(text);
  if (intent === 'unsupported') return null;
  if (
    /\bor\b/i.test(text) &&
    (intent === 'create' || intent === 'update' || intent === 'delete')
  ) {
    throw new Error('Please choose one event and one time.');
  }

  if (intent === 'create') {
    const body = text.replace(/^(?:add|schedule|create|book)\b\s*/i, '');
    const { duration, remainder } = extractDuration(body);
    const { category, remainder: uncategorised } = categoryFrom(remainder);
    const allDay = /\ball[ -]day\b/i.test(uncategorised);
    const { when, remainder: title } = extractDate(
      uncategorised.replace(/\ball[ -]day\b/gi, ''),
      now,
    );
    return {
      intent,
      title: /^events?$/i.test(cleanTitle(title)) ? '' : cleanTitle(title),
      when,
      allDay,
      duration,
      category: category ?? 'personal',
    };
  }

  if (intent === 'update') {
    const rename = /^rename\b/i.test(text);
    const body = text.replace(
      /^(?:move|reschedule|update|change|rename)\b\s*/i,
      '',
    );
    const split = /^(.*?)\s+to\s+(.+)$/i.exec(body);
    const target = parseTarget(split?.[1] ?? body, now);
    if (rename)
      return {
        intent,
        rename,
        target,
        title: split ? cleanTitle(split[2]) : undefined,
      };
    const { duration, remainder } = extractDuration(split?.[2] ?? '');
    const { when, remainder: unused } = extractDate(remainder, now);
    if (split && (!when || cleanTitle(unused))) {
      throw new Error(
        'Please specify a new date or time. Use “rename” to change the title.',
      );
    }
    return { intent, rename, target, when, duration };
  }

  if (intent === 'delete') {
    const body = text.replace(/^(?:delete|remove|cancel)\b\s*/i, '');
    if (/^(?:(?:my|the)\s+)?(?:all|every|everything)\b/i.test(body))
      throw new Error('Please choose one event to delete.');
    return { intent, target: parseTarget(body, now) };
  }

  const { duration, remainder: noDuration } =
    intent === 'free'
      ? extractDuration(text)
      : { duration: undefined, remainder: text };
  const { when, remainder } = extractDate(noDuration, now);
  if (intent === 'search') {
    const body = remainder
      .replace(
        /^(?:find|search(?: for)?|look for|semantic search(?: for)?)\b\s*/i,
        '',
      )
      .replace(/^all\b\s*/i, '');
    const { category, remainder: query } = categoryFrom(body);
    const related =
      /^(?:my\s+|the\s+)?(?:(personal|work|health|study|other)\s+)?(?:events?|appointments?)\s+(?:related to|similar to|about)\s*(.*)$/i.exec(
        query.trim(),
      );
    const semantic = Boolean(related) || /^semantic search\b/i.test(text);
    const keyword = cleanTitle(
      cleanTitle(related ? related[2] : query).replace(
        /\b(?:events?|appointments?)\s*$/i,
        '',
      ),
    );
    const exactCategory = categorySchema.safeParse(keyword.toLowerCase());
    const relatedCategory = related?.[1]
      ? categorySchema.parse(related[1].toLowerCase())
      : undefined;
    return {
      intent,
      when,
      semantic,
      category:
        category ??
        relatedCategory ??
        (!semantic && exactCategory.success ? exactCategory.data : undefined),
      keyword: !semantic && exactCategory.success ? '' : keyword,
    };
  }
  return { intent, when, duration };
}
