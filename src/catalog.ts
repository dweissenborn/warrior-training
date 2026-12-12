import { type Exercise, type Movement, type Pattern, type Plan, type Target, target } from './model.ts'

export const equipment = [
  { name: 'Kettlebells', options: '40, 50, 60 lb' },
  { name: 'Weighted vest', options: '15, 22, 45 lb' },
  { name: 'Pull-up bar', options: 'Overhand, neutral, underhand grips' },
  { name: 'Plyo boxes', options: '20, 32, 40 in' },
  { name: 'Parallettes', options: '10 in' },
  { name: 'Roman chair / power tower', options: 'Full-range dip handles and leg raises' },
  { name: 'Exercise ball', options: 'Hamstring curls and core work' },
]

export const resistanceOptions = [
  'Bodyweight', '15 lb vest', '22 lb vest', '45 lb vest',
  '40 lb KB', '50 lb KB', '60 lb KB',
  '60 lb KB + 15 lb vest', '60 lb KB + 22 lb vest', '60 lb KB + 45 lb vest',
  '20 in box', '32 in box', '40 in box',
]

function exercise(id: string, name: string, pattern: Pattern, equipment: string, goal: Target, resistance = 'Bodyweight'): Exercise {
  return { id, name, pattern, equipment, target: goal, resistance }
}

export const catalog: Exercise[] = [
  exercise('pull-up', 'Strict pull-up', 'Pull', 'Pull-up bar', target(8)),
  exercise('chin-up', 'Chin-up', 'Pull', 'Pull-up bar', target(6, 10)),
  exercise('neutral-pull-up', 'Neutral-grip pull-up', 'Pull', 'Pull-up bar', target(6, 10)),
  exercise('weighted-pull-up', 'Weighted pull-up', 'Pull', 'Pull-up bar + weighted vest', target(4, 8), '15 lb vest'),
  exercise('paused-pull-up', 'Paused pull-up', 'Pull', 'Pull-up bar', target(4, 6)),
  exercise('eccentric-pull-up', 'Slow-eccentric pull-up', 'Pull', 'Pull-up bar', target(4, 6)),
  exercise('archer-pull-up', 'Archer pull-up', 'Pull', 'Pull-up bar', target(3, 5, 'reps', true)),
  exercise('row', 'One-arm kettlebell row', 'Pull', 'Kettlebell', target(8, 12, 'reps', true), '60 lb KB'),
  exercise('deficit-push-up', 'Deficit push-up', 'Push', 'Parallettes', target(15)),
  exercise('decline-push-up', 'Decline push-up', 'Push', 'Plyo box', target(15, 20), '20 in box'),
  exercise('close-grip-push-up', 'Close-grip push-up', 'Push', 'Floor or parallettes', target(8, 12)),
  exercise('pseudo-planche', 'Pseudo-planche push-up', 'Push', 'Floor or parallettes', target(6, 10)),
  exercise('plyo-push-up', 'Plyometric push-up', 'Power', 'Floor', target(3, 5)),
  exercise('dip', 'Full-range dip', 'Push', 'Roman chair dip handles', target(10)),
  exercise('weighted-dip', 'Weighted dip', 'Push', 'Roman chair dip handles + weighted vest', target(5, 10), '15 lb vest'),
  exercise('floor-press', 'Kettlebell floor press', 'Push', 'Kettlebell', target(8, 12, 'reps', true), '50 lb KB'),
  exercise('goblet-squat', 'Goblet squat', 'Legs', 'Kettlebell', target(15), '50 lb KB'),
  exercise('split-squat', 'Bulgarian split squat', 'Legs', 'Kettlebell + plyo box', target(8, 12, 'reps', true), '40 lb KB'),
  exercise('step-up', 'Box step-up', 'Legs', 'Plyo box', target(8, 12, 'reps', true), '20 in box'),
  exercise('swing', 'Kettlebell swing', 'Hinge', 'Kettlebell', target(20), '50 lb KB'),
  exercise('single-leg-rdl', 'Single-leg kettlebell RDL', 'Hinge', 'Kettlebell', target(8, 12, 'reps', true), '40 lb KB'),
  exercise('back-extension', 'Roman chair back extension', 'Hinge', 'Roman chair', target(10, 15)),
  exercise('ball-curl', 'Exercise-ball hamstring curl', 'Hinge', 'Exercise ball', target(12, 15)),
  exercise('box-jump', 'Box jump', 'Power', 'Plyo box', target(6), '20 in box'),
  exercise('broad-jump', 'Broad jump', 'Power', 'Clear floor space', target(3, 5)),
  exercise('split-jump', 'Split squat jump', 'Power', 'Floor', target(4, 6, 'reps', true)),
  exercise('clean-press', 'Kettlebell clean and press', 'Power', 'Kettlebell', target(5, 8, 'reps', true), '40 lb KB'),
  exercise('hanging-leg-raise', 'Hanging leg raise', 'Core', 'Pull-up bar', target(12)),
  exercise('roman-leg-raise', 'Roman chair leg raise', 'Core', 'Roman chair', target(12, 15)),
  exercise('l-sit', 'Parallette L-sit', 'Core', 'Parallettes', target(10, 20, 'seconds')),
  exercise('plank', 'Plank', 'Core', 'Floor', target(30, 45, 'seconds')),
  exercise('get-up', 'Turkish get-up', 'Core', 'Floor or kettlebell', target(2, 3, 'reps', true)),
  exercise('suitcase-carry', 'Suitcase carry', 'Carry', 'Kettlebell', target(45, 60, 'seconds', true), '60 lb KB'),
  exercise('burpee', 'Burpee', 'Conditioning', 'Floor', target(10)),
]

type Prescription = Partial<Pick<Movement, 'target' | 'resistance' | 'sets' | 'restSeconds'>>
type Entry = [exerciseId: string, prescription?: Prescription]

function plan(id: string, name: string, focus: string, description: string, mode: Plan['mode'], entries: Entry[]): Plan {
  const movements = entries.map(([exerciseId, prescription], index) => {
    const exercise = catalog.find(item => item.id === exerciseId)
    if (!exercise) throw new Error('Unknown exercise ' + exerciseId)
    return { ...exercise, id: id + '-' + (index + 1), exerciseId, sets: 3, restSeconds: 90, ...prescription }
  })
  return { id, name, focus, description, mode, rounds: 3, roundRestSeconds: 90, movements }
}

export const templates: Plan[] = [
  plan('warrior-circuit', 'Warrior Circuit', 'Full body', 'Eight stations. Start with three rounds, build to four, and rest 90–120 seconds between rounds.', 'circuit', [
    ['pull-up'], ['deficit-push-up'], ['dip'], ['goblet-squat'], ['swing'], ['box-jump'], ['hanging-leg-raise'], ['burpee'],
  ]),
  plan('pull-hinge', 'Pull & Hinge', 'Strength', 'Weighted pulling, a single-leg hinge, and a grip finisher.', 'sets', [
    ['weighted-pull-up', { sets: 4, restSeconds: 120 }],
    ['row', { sets: 4 }],
    ['single-leg-rdl'],
    ['suitcase-carry', { target: target(60, 60, 'seconds', true), restSeconds: 60 }],
  ]),
  plan('push-squat', 'Push & Squat', 'Strength', 'Full-range dips and loaded squats with a single-leg accessory.', 'sets', [
    ['weighted-dip', { sets: 4, restSeconds: 120 }],
    ['goblet-squat', { sets: 4, target: target(8, 12), resistance: '60 lb KB + 15 lb vest', restSeconds: 120 }],
    ['split-squat', { target: target(8, 10, 'reps', true) }],
    ['deficit-push-up', { target: target(15, 20), restSeconds: 60 }],
  ]),
  plan('lower-body', 'Lower Body', 'Strength', 'Squat, hinge, and train the hamstrings with the exercise ball.', 'sets', [
    ['goblet-squat', { sets: 4, target: target(8, 12), resistance: '60 lb KB', restSeconds: 120 }],
    ['split-squat'], ['single-leg-rdl'], ['ball-curl', { restSeconds: 60 }],
  ]),
  plan('power-conditioning', 'Power & Conditioning', 'Power', 'Box jumps and kettlebell power, followed by a conditioning circuit.', 'circuit', [
    ['box-jump', { target: target(5, 8) }], ['clean-press'], ['swing', { target: target(15, 20), resistance: '60 lb KB' }], ['burpee'],
  ]),
  plan('upper-accessories', 'Upper Body Accessories', 'Accessories', 'Use alternate grips and pressing patterns to add upper-body volume.', 'sets', [
    ['neutral-pull-up'], ['decline-push-up'], ['floor-press'], ['row', { sets: 4 }],
  ]),
  plan('core-carries', 'Core & Carries', 'Core & grip', 'Get-ups, leg raises, and loaded carries with time tracked per side.', 'sets', [
    ['get-up', { restSeconds: 60 }], ['roman-leg-raise', { restSeconds: 60 }],
    ['l-sit', { restSeconds: 60 }], ['suitcase-carry', { restSeconds: 60 }],
  ]),
]
