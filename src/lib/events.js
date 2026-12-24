// Competition events participants represent the lab in. Admin assigns one event
// per participant; participants see it on their dashboard and profile.
export const EVENT_CATALOG = [
  {
    name: 'Robo Soccer',
    tagline: 'Autonomous two-team robot soccer — build, sense and score.',
    tone: 'blue',
  },
  {
    name: 'Robo War',
    tagline: 'Combat robotics knockout arena — durability and weapon control.',
    tone: 'red',
  },
  {
    name: 'Line Follower',
    tagline: 'Fastest autonomous bot around the line track.',
    tone: 'amber',
  },
  {
    name: 'Autonomous Drone Challenge',
    tagline: 'Waypoint navigation, obstacle avoidance and payload drop.',
    tone: 'teal',
  },
  {
    name: 'Smart Automation',
    tagline: 'Sensor-driven automation prototypes for real-world tasks.',
    tone: 'violet',
  },
  {
    name: 'Project Expo',
    tagline: 'Open innovation showcase judged on impact and design.',
    tone: 'navy',
  },
];

export const EVENT_NAMES = EVENT_CATALOG.map((e) => e.name);

export function eventMeta(name) {
  const needle = String(name || '').trim().toLowerCase();
  if (!needle) return null;
  return (
    EVENT_CATALOG.find(
      (e) => e.name.toLowerCase() === needle || e.name.toLowerCase().includes(needle),
    ) || null
  );
}

/** Badge tone for a participant's event; unknown/custom events fall back to slate. */
export function eventTone(name, fallback = 'slate') {
  return eventMeta(name)?.tone || fallback;
}
