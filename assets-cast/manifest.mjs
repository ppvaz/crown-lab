
export const UNKNOWN = 'unknown';

export const SERVICE = 'meshy.ai';

export const LICENCE_UNREAD = UNKNOWN;

export const ROLE_ACTIONS = Object.freeze({
  idle: { actionId: 0, action: 'Idle' },
  walk: { actionId: 30, action: 'Casual_Walk' },
  run: { actionId: 16, action: 'RunFast' },
  guard: { actionId: 138, action: 'Block1' },
  stagger: { actionId: 178, action: 'Hit_Reaction' },
  dead: { actionId: 8, action: 'Dead' },
});

export const BODIES = Object.freeze({
  king: {
    castId: 'player',
    brief: 'A king in a white and gold cloak over plate, crowned, carrying a longsword.',
    briefIsRecord: false,
    service: 'hand-built: tools/blender/cast_body.py with the design in tools/blender/cast_designs.py',
    modelVersion: 'none',
    generationId: 'none',
    prompt: 'none',
    generatedAt: '2026-12-15',
    licence: LICENCE_UNREAD,
    kind: 'built',
    clips: [],
    clipActionIds: 'none',
    evidence: 'built from code in this repository by `node scripts/build-cast-body.mjs --body=king`; '
      + 'clips authored by scripts/author-cast-clips.mjs; generatedAt is the date the design was written',
  },

  guard: {
    castId: 'guard',
    brief: 'Crimson sentinel in plate and tabard with a halberd and a kite shield.',
    briefIsRecord: false,
    service: 'hand-built: tools/blender/cast_body.py with the design in tools/blender/cast_designs.py',
    modelVersion: 'none',
    generationId: 'none',
    prompt: 'none',
    generatedAt: '2026-12-15',
    licence: LICENCE_UNREAD,
    kind: 'built',
    clips: [],
    clipActionIds: 'none',
    evidence: 'built from code in this repository by `node scripts/build-cast-body.mjs --body=guard`; '
      + 'clips authored by scripts/author-cast-clips.mjs; generatedAt is the date the design was written',
  },

  first_blade: {
    castId: 'first_blade',
    brief: 'Ember Harvester — the king’s mirror, a blade hanging at his side.',
    briefIsRecord: false,
    service: SERVICE,
    modelVersion: UNKNOWN,
    generationId: UNKNOWN,
    prompt: UNKNOWN,
    generatedAt: '2026-08-06T22:46:58',
    licence: LICENCE_UNREAD,
    kind: 'texture',
    clips: [],
    clipActionIds: UNKNOWN,
    evidence: 'generatedAt derived from Meshy_AI_Ember_Harvester_0806224658_texture.blend',
  },

  duelist: {
    castId: 'duelist',
    brief: 'Azure Sentinel, carrying a Sunring Blade delivered as its own mesh.',
    briefIsRecord: false,
    service: SERVICE,
    modelVersion: UNKNOWN,
    generationId: UNKNOWN,
    prompt: UNKNOWN,
    generatedAt: '2026-08-06T23:18:58',
    licence: LICENCE_UNREAD,
    kind: 'texture',
    clips: [],
    clipActionIds: UNKNOWN,
    props: ['Sunring Blade (Meshy_AI_Sunring_Blade_0806231912)'],
    evidence: 'generatedAt derived from Meshy_AI_Azure_Sentinel_0806231858_texture.blend',
  },

  glass_regent: {
    castId: 'glass_regent',
    brief: 'Crystal Warden — a masked regent in a crystal-trimmed cloak, two shards orbiting his '
      + 'hood, a forked staff cradling a third.',
    briefIsRecord: false,
    service: SERVICE,
    modelVersion: UNKNOWN,
    generationId: UNKNOWN,
    prompt: UNKNOWN,
    generatedAt: '2026-08-10T19:18:09',
    licence: LICENCE_UNREAD,
    kind: 'texture',
    clips: [],
    clipActionIds: UNKNOWN,
    roleActions: {
      attackLight: { actionId: 129, action: 'mage_soell_cast' },
      attackHeavy: { actionId: 125, action: 'Charged_Spell_Cast' },
      roar: { actionId: 127, action: 'Charged_Ground_Slam' },
    },
    heightMeters: 1.906,
    evidence: 'generatedAt derived from the MMDDHHMMSS field of '
      + 'Meshy_AI_Crystal_Warden_0810191809_texture.blend; the first source preserved in '
      + '.crown-private/cast-source/ on arrival rather than read from a since-cleared ~/Downloads',
  },

  archer: {
    castId: 'archer',
    brief: 'Moonshadow Archer with a quiver, carrying a wooden bow delivered as its own mesh.',
    briefIsRecord: false,
    service: SERVICE,
    modelVersion: UNKNOWN,
    generationId: UNKNOWN,
    prompt: UNKNOWN,
    generatedAt: '2026-08-06T23:18:49',
    licence: LICENCE_UNREAD,
    kind: 'texture',
    clips: [],
    clipActionIds: UNKNOWN,
    props: ['Wooden Bow (Meshy_AI_Wooden_Bow_0806231838)'],
    evidence: 'generatedAt derived from Meshy_AI_Moonshadow_Archer_0806231849_texture.blend',
  },
});
