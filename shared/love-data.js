/**
 * Anniversary Couple Quiz — canonical content shared by the browser UI, the
 * local realtime server and the Cloudflare Durable Object worker.
 *
 * Keep this file free of DOM/Node APIs: it is bundled for all three runtimes.
 */

export const TOTAL_QUESTIONS = 10;
export const OPTIONS_PER_QUESTION = 4;
export const POINTS_PER_MATCH = 10;
export const CAKE_MIN_SCORE = 60;
export const ROOM_CODE_LENGTH = 6;
export const MAX_NAME_LENGTH = 24;
export const ROOM_EXPIRY_DAYS = 30;

/** The 10 questions both partners answer independently. */
export const QUESTIONS = [
  {
    id: 'q1',
    emoji: '🕯️',
    question: "What's our perfect date night?",
    options: [
      'Cozy dinner at home',
      'Long drive with loud music',
      'Movie marathon & snacks',
      'Street-food adventure',
    ],
  },
  {
    id: 'q2',
    emoji: '🙈',
    question: 'After a silly fight, who says sorry first?',
    options: [
      'Me — every single time',
      'My partner, always',
      'Whoever gets hungry first',
      'We forget why we fought',
    ],
  },
  {
    id: 'q3',
    emoji: '💞',
    question: "What's our real love language?",
    options: [
      'Long hugs & cuddles',
      'Little notes & surprises',
      'Endless late-night talks',
      'Doing small things for each other',
    ],
  },
  {
    id: 'q4',
    emoji: '✈️',
    question: 'Where would we run away for our dream trip?',
    options: [
      'Beach sunrises',
      'Mountain coffee mornings',
      'A romantic foreign city',
      "Anywhere, as long as we're together",
    ],
  },
  {
    id: 'q5',
    emoji: '🍜',
    question: "What's our go-to comfort food?",
    options: ['Pizza night', 'Midnight ice cream', 'Momos & chai', 'Anything with chocolate'],
  },
  {
    id: 'q6',
    emoji: '🎶',
    question: "Which song feels like 'our song'?",
    options: [
      'A slow, dreamy love ballad',
      'An upbeat dance number',
      'A timeless Bollywood classic',
      'Our own off-key duet',
    ],
  },
  {
    id: 'q7',
    emoji: '😤',
    question: "What do we 'argue' about the most?",
    options: [
      'Who stole the blanket',
      'What to watch next',
      'Who loves whom more',
      'The last bite of food',
    ],
  },
  {
    id: 'q8',
    emoji: '🥰',
    question: "What's the cutest thing we do together?",
    options: [
      'Silly selfies',
      'Late-night talks',
      'Matching outfits',
      'Singing badly in the car',
    ],
  },
  {
    id: 'q9',
    emoji: '🎬',
    question: 'If our love story were a movie, it would be...',
    options: ['A rom-com', 'A fairytale romance', 'An action-adventure duo', 'A comedy of errors'],
  },
  {
    id: 'q10',
    emoji: '❤️',
    question: "What's the best part of being 'us'?",
    options: [
      'Laughing at everything',
      "Always having each other's back",
      'The little everyday moments',
      'All of it — every single bit',
    ],
  },
];

/** Funny couple challenges unlocked after the joint cake cut. */
export const ACTIVITIES = [
  {
    id: 'drama',
    emoji: '😂',
    title: 'Who is the biggest drama queen/king?',
    text: 'Strike your most dramatic pose and point at the guilty one. Extra points for fake tears and a gasp!',
  },
  {
    id: 'dance10',
    emoji: '💃',
    title: 'Both partners must perform a funny dance for 10 seconds.',
    text: 'Hit start and show off your silliest moves. No rhythm required — only commitment!',
    seconds: 10,
  },
  {
    id: 'song',
    emoji: '🎤',
    title: 'Sing a romantic song together.',
    text: 'Pick your song and belt it out together. Bad singing is encouraged; harmony is optional.',
  },
  {
    id: 'face',
    emoji: '🤣',
    title: 'Make the funniest face and take a screenshot.',
    text: 'Camera ready! Pull your goofiest face and capture the masterpiece forever.',
  },
  {
    id: 'imitate',
    emoji: '🗣️',
    title: "Imitate each other's voice.",
    text: "Do your best impression of your partner's most iconic line. Keep it sweet, not savage!",
  },
  {
    id: 'dance15',
    emoji: '🕺',
    title: 'Do a 15-second silly dance challenge.',
    text: 'Start the timer and dance like nobody is watching. Wobbly knees and dad moves welcome!',
    seconds: 15,
  },
  {
    id: 'compliments',
    emoji: '❤️',
    title: 'Give each other three compliments.',
    text: 'Three out-loud compliments each, one after another. Make your partner blush!',
  },
  {
    id: 'firstmeet',
    emoji: '🎭',
    title: 'Act out your first meeting.',
    text: 'Recreate the moment you first met — dramatic slow motion and exaggerated butterflies encouraged!',
  },
  {
    id: 'selfie',
    emoji: '📸',
    title: 'Take a funny couple selfie.',
    text: 'Silly faces, bunny ears, double chin — frame it and keep it forever.',
  },
  {
    id: 'boss',
    emoji: '👑',
    title: 'Decide who is the boss of the relationship.',
    text: "Negotiate lovingly. Hint: the correct answer is probably 'both of us'.",
  },
];

/**
 * Score tiers. Every tier is written to feel like a prize — a low score is
 * never a loss, it just changes the award.
 */
export const TIERS = [
  {
    id: 'friendship',
    min: 0,
    max: 29,
    emoji: '🤝',
    title: 'Funny Friendship Award',
    badge: 'Besties in Love',
    tagline: 'Laughing through life together',
    unlocks: false,
    accent: '#c97b5d',
    message:
      "Plot twist: you two are the funniest best friends in love! Matching every answer is overrated — nobody makes each other laugh like you do, and that's the real jackpot. 🤝",
  },
  {
    id: 'cute',
    min: 30,
    max: 49,
    emoji: '🧸',
    title: 'Cute Couple Award',
    badge: 'Adorably Opposite',
    tagline: 'Opposites attract — adorably',
    unlocks: false,
    accent: '#e0788f',
    message:
      "Opposites attract, and you two are the cutest proof! Every different answer just means there's more of each other to discover. Cuddle level: expert. 🧸",
  },
  {
    id: 'detectives',
    min: 50,
    max: 59,
    emoji: '🕵️',
    title: 'Love Detectives Award',
    badge: 'Certified Heart Detectives',
    tagline: 'So close — and the mystery is half the fun',
    unlocks: false,
    accent: '#b8874b',
    message:
      "Ooh, so close! You already know each other's hearts pretty well, and the little mysteries left are half the fun. Consider yourselves certified Love Detectives. 🕵️",
  },
  {
    id: 'anniversary',
    min: 60,
    max: 79,
    emoji: '🎉',
    title: 'Anniversary Celebration Unlocked',
    badge: 'Made for Each Other',
    tagline: 'The surprise is officially unlocked!',
    unlocks: true,
    accent: '#c2183f',
    message:
      "You two just get each other! Sixty-plus percent of answers matched — which means your anniversary surprise is officially unlocked. Let's celebrate! 🎉",
  },
  {
    id: 'perfect',
    min: 80,
    max: 99,
    emoji: '💞',
    title: 'Perfect Partners Celebration',
    badge: 'Perfectly in Sync',
    tagline: 'Almost every answer matched!',
    unlocks: true,
    accent: '#b3123a',
    message:
      "Almost every single answer matched! You two are the definition of 'written in the stars' — perfectly in sync and ready for an extra-special celebration. 💞",
  },
  {
    id: 'soulmate',
    min: 100,
    max: 100,
    emoji: '👑',
    title: 'Soulmate Achievement',
    badge: '100% Soulmates',
    tagline: 'A perfect ten out of ten!',
    unlocks: true,
    accent: '#d4a24c',
    message:
      "Ten out of ten! A PERFECT match! You don't just finish each other's sentences — you finished each other's answers. Bow down to the golden crown, soulmates! 👑",
  },
];

/**
 * @param {number} score
 * @returns {(typeof TIERS)[number]}
 */
export function tierForScore(score) {
  const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  return TIERS.find((t) => s >= t.min && s <= t.max) ?? TIERS[0];
}

/**
 * @param {string} id
 * @returns {(typeof ACTIVITIES)[number] | undefined}
 */
export function activityById(id) {
  return ACTIVITIES.find((a) => a.id === id);
}
