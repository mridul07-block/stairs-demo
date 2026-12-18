/**
 * What STAIRS sells, from the prices on their own website (docs/research). Physiotherapy,
 * strength and massage session packs are not published, so those four are our own sample packs.
 * Amounts are rupees here and are turned into paise when written.
 */
export const SERVICES = [
  {
    key: 'physio',
    name: 'Physiotherapy',
    kind: 'physio',
    bookable: true,
    unit: 'session',
    price: 1500,
  },
  {
    key: 'massage',
    name: 'Sports massage',
    kind: 'massage',
    bookable: true,
    unit: 'session',
    price: 2500,
  },
  {
    key: 'strength',
    name: 'Strength, one to one',
    kind: 'strength',
    bookable: true,
    unit: 'session',
    price: 1500,
  },
  {
    key: 'strength-semi',
    name: 'Strength, semi-personal',
    kind: 'strength',
    bookable: true,
    unit: 'session',
    price: 1500,
  },
  {
    key: 'online-strength',
    name: 'Online strength class',
    kind: 'strength',
    bookable: false,
    unit: 'session',
    price: 375,
  },
  {
    key: 'running',
    name: 'Fit2Run running plan',
    kind: 'running',
    bookable: false,
    unit: 'month',
    price: 1400,
  },
  {
    key: 'nutrition',
    name: 'Nutrition plan',
    kind: 'nutrition',
    bookable: false,
    unit: 'month',
    price: 6000,
  },
] as const;

export type ServiceKey = (typeof SERVICES)[number]['key'];

interface PackageSeed {
  name: string;
  family?: string;
  size?: number;
  days: number;
  /** Service, quantity, price of the whole line in rupees. */
  items: readonly (readonly [ServiceKey, number, number])[];
}

export const PACKAGES: readonly PackageSeed[] = [
  {
    name: '10 physiotherapy sessions',
    family: 'physio',
    size: 10,
    days: 60,
    items: [['physio', 10, 13500]],
  },
  {
    name: '6 physiotherapy sessions',
    family: 'physio',
    size: 6,
    days: 45,
    items: [['physio', 6, 8400]],
  },
  { name: '12 strength sessions', days: 60, items: [['strength', 12, 16200]] },
  { name: '6 massage sessions', days: 60, items: [['massage', 6, 13500]] },
  {
    name: 'Fit2Run all-inclusive, 3 months',
    family: 'fit2run-all',
    size: 3,
    days: 92,
    items: [
      ['running', 3, 4200],
      ['physio', 6, 7200],
      ['massage', 6, 12000],
      ['strength-semi', 6, 7200],
      ['nutrition', 3, 14400],
    ],
  },
  {
    name: 'Fit2Run all-inclusive, 6 months',
    family: 'fit2run-all',
    size: 6,
    days: 183,
    items: [
      ['running', 6, 8400],
      ['physio', 12, 14400],
      ['massage', 12, 24000],
      ['strength-semi', 12, 14400],
      ['nutrition', 6, 30400],
    ],
  },
  {
    name: 'Fit2Run running plan, 3 months',
    family: 'fit2run-run',
    size: 3,
    days: 92,
    items: [['running', 3, 4200]],
  },
  {
    name: 'Fit2Run running plan, 6 months',
    family: 'fit2run-run',
    size: 6,
    days: 183,
    items: [['running', 6, 8400]],
  },
  {
    name: 'Fit2Run running plan, 12 months',
    family: 'fit2run-run',
    size: 12,
    days: 365,
    items: [['running', 12, 16800]],
  },
  {
    name: 'Online strength, 12 sessions',
    family: 'online-strength',
    size: 12,
    days: 30,
    items: [['online-strength', 12, 4500]],
  },
  {
    name: 'Online strength, 36 sessions',
    family: 'online-strength',
    size: 36,
    days: 92,
    items: [['online-strength', 36, 12500]],
  },
  {
    name: 'Online strength, 72 sessions',
    family: 'online-strength',
    size: 72,
    days: 183,
    items: [['online-strength', 72, 25000]],
  },
  {
    name: 'Nutrition plan, 3 months',
    family: 'nutrition',
    size: 3,
    days: 92,
    items: [['nutrition', 3, 18000]],
  },
  {
    name: 'Nutrition plan, 6 months',
    family: 'nutrition',
    size: 6,
    days: 183,
    items: [['nutrition', 6, 38000]],
  },
];

/** Invented ads. `chat` is what one WhatsApp chat costs in rupees; `extra` is how many chats come to nothing for each that buys. */
export const ADS = [
  {
    code: 'KNEE',
    campaign: 'Physiotherapy, Bengaluru',
    name: 'Knee pain when you run?',
    chat: 165,
    extra: 5.5,
  },
  { code: 'F2R', campaign: 'Fit2Run', name: 'Fit2Run: new season', chat: 180, extra: 8 },
  {
    code: 'DESK',
    campaign: 'Physiotherapy, Bengaluru',
    name: 'Back pain at your desk',
    chat: 210,
    extra: 14,
  },
  { code: 'MSG', campaign: 'Massage', name: 'Massage offer', chat: 390, extra: 0 },
] as const;

/** Our own short exercise list, in plain words. Not taken from anyone's material. */
export const EXERCISES = [
  ['Heel raises', 'Stand tall, rise slowly onto your toes, lower slowly.'],
  ['Wall sit', 'Back flat on the wall, knees bent, hold.'],
  ['Glute bridge', 'Lie on your back, feet flat, lift your hips and lower slowly.'],
  ['Side-lying leg lift', 'Lie on your side, lift the top leg without rolling back.'],
  ['Step-down', 'Stand on a low step and lower the other heel to the floor slowly.'],
  ['Bird dog', 'On hands and knees, reach one arm and the opposite leg, hold, swap.'],
  ['Shoulder blade squeeze', 'Sit tall, draw your shoulder blades back and down, hold.'],
  ['Band pull-apart', 'Hold a band at chest height and pull it apart with straight arms.'],
  ['Chin tuck', 'Sit tall, draw your chin straight back, hold, release.'],
  ['Calf stretch', 'Hands on a wall, one leg back with the heel down, hold.'],
  ['Clamshell', 'Lie on your side with knees bent, lift the top knee, feet together.'],
  ['Single-leg balance', 'Stand on one leg near a wall, hold steady, then swap.'],
  ['Wrist curl', 'Forearm on a table, palm up, lift a light weight with the wrist, lower slowly.'],
  ['Forearm stretch', 'Arm straight in front, palm down, ease the hand back, hold.'],
] as const;

type ExerciseName = (typeof EXERCISES)[number][0];

export const NEEDS = {
  physio: [
    'Left knee pain, runner',
    'Lower back pain',
    'Shoulder pain',
    'Neck pain, desk job',
    'After knee surgery',
    'Tennis elbow',
    'Ankle sprain',
    'Hip pain when running',
    'Heel pain',
    'Wrist pain',
  ],
  strength: [
    'Strength training',
    'Getting back to sport',
    'Training for a first 10K',
    'General fitness',
  ],
  massage: ['Recovery after long runs', 'Tight shoulders', 'Recovery between races'],
  running: ['Training for a half marathon', 'First 10K', 'Running faster'],
} as const;

/**
 * What goes with each physiotherapy need, so one client's form, exercises and notes tell the
 * same story. Areas use the keys of the body picture; "worse" uses the form's own choices.
 */
export const CARE: Record<
  (typeof NEEDS.physio)[number],
  {
    areas: readonly string[];
    worse: readonly string[];
    goals: readonly string[];
    exercises: readonly ExerciseName[];
    history?: string;
    runner?: true;
  }
> = {
  'Left knee pain, runner': {
    areas: ['left_knee'],
    worse: ['Running', 'Stairs'],
    goals: ['Run without pain', 'Run 10 km again'],
    exercises: ['Wall sit', 'Step-down', 'Glute bridge', 'Side-lying leg lift'],
    runner: true,
  },
  'Lower back pain': {
    areas: ['lower_back'],
    worse: ['Sitting for long', 'Bending', 'Lifting'],
    goals: ['Work a full day without pain', 'Lift without pain'],
    exercises: ['Bird dog', 'Glute bridge', 'Side-lying leg lift'],
  },
  'Shoulder pain': {
    areas: ['right_shoulder'],
    worse: ['Lifting', 'Lying down', 'Sport or exercise'],
    goals: ['Reach overhead without pain', 'Get back to sport'],
    exercises: ['Shoulder blade squeeze', 'Band pull-apart'],
  },
  'Neck pain, desk job': {
    areas: ['neck'],
    worse: ['Sitting for long'],
    goals: ['Work a full day without pain'],
    exercises: ['Chin tuck', 'Shoulder blade squeeze', 'Band pull-apart'],
  },
  'After knee surgery': {
    areas: ['right_knee'],
    worse: ['Stairs', 'Walking'],
    goals: ['Walk without a limp', 'Get back to sport'],
    exercises: ['Wall sit', 'Heel raises', 'Glute bridge', 'Step-down'],
    history: 'Knee operation earlier this year',
  },
  'Tennis elbow': {
    areas: ['right_elbow'],
    worse: ['Lifting', 'Sport or exercise'],
    goals: ['Play without pain', 'Grip without pain'],
    exercises: ['Wrist curl', 'Forearm stretch'],
  },
  'Ankle sprain': {
    areas: ['left_ankle'],
    worse: ['Walking', 'Stairs', 'Running'],
    goals: ['Walk without pain', 'Get back to sport'],
    exercises: ['Heel raises', 'Single-leg balance', 'Calf stretch'],
  },
  'Hip pain when running': {
    areas: ['right_hip'],
    worse: ['Running'],
    goals: ['Run without pain'],
    exercises: ['Glute bridge', 'Clamshell', 'Side-lying leg lift'],
    runner: true,
  },
  'Heel pain': {
    areas: ['left_ankle'],
    worse: ['Standing for long', 'Walking'],
    goals: ['Walk without pain', 'Stand through a work day'],
    exercises: ['Calf stretch', 'Heel raises'],
  },
  'Wrist pain': {
    areas: ['right_wrist'],
    worse: ['Lifting', 'Sport or exercise'],
    goals: ['Work without pain', 'Lift without pain'],
    exercises: ['Wrist curl', 'Forearm stretch'],
  },
};

/** What people who tapped each ad came for, when they came for physiotherapy. */
export const AD_NEEDS: Record<'KNEE' | 'DESK' | 'F2R', readonly (typeof NEEDS.physio)[number][]> = {
  KNEE: ['Left knee pain, runner'],
  DESK: ['Lower back pain', 'Neck pain, desk job'],
  F2R: ['Left knee pain, runner', 'Hip pain when running', 'Heel pain'],
};

export const FIRST_NAMES = [
  'Aarav',
  'Aditi',
  'Ajay',
  'Akash',
  'Alok',
  'Amit',
  'Ananya',
  'Anil',
  'Anita',
  'Arjun',
  'Arun',
  'Asha',
  'Bela',
  'Bhavna',
  'Chetan',
  'Deepa',
  'Dev',
  'Divya',
  'Esha',
  'Farah',
  'Farid',
  'Gauri',
  'Gopal',
  'Harsh',
  'Hema',
  'Imran',
  'Isha',
  'Ishan',
  'Jai',
  'Jaya',
  'Joseph',
  'Karan',
  'Kavya',
  'Kiran',
  'Kunal',
  'Lata',
  'Leela',
  'Madhu',
  'Manoj',
  'Maya',
  'Meera',
  'Mohit',
  'Naveen',
  'Neel',
  'Neha',
  'Nikhil',
  'Nisha',
  'Nitin',
  'Omar',
  'Pari',
  'Paul',
  'Pooja',
  'Prakash',
  'Priya',
  'Rahul',
  'Rajesh',
  'Rekha',
  'Reema',
  'Rhea',
  'Ritu',
  'Rohan',
  'Rohit',
  'Sahil',
  'Sana',
  'Sanjay',
  'Sara',
  'Seema',
  'Shreya',
  'Sneha',
  'Sunil',
  'Suresh',
  'Swati',
  'Tanvi',
  'Tara',
  'Uma',
  'Varsha',
  'Varun',
  'Vikram',
  'Yash',
  'Zoya',
] as const;
export const LAST_NAMES = [
  'Agarwal',
  'Anand',
  'Bedi',
  'Bhat',
  'Chandra',
  'Das',
  'Desai',
  'Dutta',
  'Fernandes',
  'Ghosh',
  'Gupta',
  'Hegde',
  'Hussain',
  'Iyer',
  'Jain',
  'Joshi',
  'Kamath',
  'Kapoor',
  'Khan',
  'Kulkarni',
  'Kumar',
  'Lal',
  'Mathew',
  'Mehta',
  'Menon',
  'Mishra',
  'Nair',
  'Narayan',
  'Pal',
  'Patel',
  'Pillai',
  'Qadir',
  'Raman',
  'Rao',
  'Reddy',
  'Roy',
  'Saxena',
  'Shah',
  'Sharma',
  'Shetty',
  'Singh',
  'Thomas',
  'Varma',
  'Verma',
] as const;
