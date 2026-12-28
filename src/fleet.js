export const fleet = [
  {
    name: 'Leviathan-L',
    type: 'Light carrier',
    length: 120,
    capacity: 50,
    summary:
      'A versatile frontline carrier with balanced defenses. Fast launch cycles keep your drones in the fight.',
    hull: 1200,
    damage: 18,
    cycle: 10,
    heat: 1,
    specialty: 'Rapid deployment',
  },
  {
    name: 'Phalanx',
    type: 'Medium carrier',
    length: 250,
    capacity: 200,
    summary: 'Its defense ring extends jamming pulses and doubles the amount of hull repaired by drones.',
    hull: 1500,
    damage: 16,
    cycle: 13,
    heat: 1,
    specialty: 'Double repairs',
  },
  {
    name: 'Colossus',
    type: 'Heavy carrier',
    length: 500,
    capacity: 1000,
    summary:
      'A heavily armored carrier with oversized hangars. Launches two extra fighters with each strike wing.',
    hull: 2000,
    damage: 21,
    cycle: 15,
    heat: 1.22,
    specialty: 'Heavy strike wings',
  },
  {
    name: 'Nomad',
    type: 'Autonomous carrier',
    length: 200,
    capacity: 500,
    summary:
      'An uncrewed gunship that trades armor for firepower. Efficient cooling lets you fire longer bursts.',
    hull: 950,
    damage: 26,
    cycle: 12,
    heat: 0.75,
    specialty: 'Rapid cooling',
  },
]
export const drones = [
  {
    id: 'strike',
    name: 'Strike',
    desc: 'Hunt nearby enemies or focus on the target you fire at.',
    time: 6,
    color: '#ffaa54',
  },
  {
    id: 'repair',
    name: 'Repair',
    desc: 'Restore hull integrity over six seconds.',
    time: 6,
    color: '#59e1b2',
  },
  {
    id: 'jam',
    name: 'Jammer',
    desc: 'Slow attackers and interrupt a charging enemy beam.',
    time: 5,
    color: '#bd9bff',
  },
  {
    id: 'recon',
    name: 'Recon',
    desc: 'Mark targets so all your weapons deal double damage.',
    time: 6,
    color: '#69d9ff',
  },
]
export const upgrades = [
  { id: 'burst', name: 'Rail accelerator', text: 'Increase gun damage by 40%.', icon: 'crosshair' },
  {
    id: 'armor',
    name: 'Composite armor',
    text: 'Add 400 max hull and restore 700 hull points.',
    icon: 'shield',
  },
  { id: 'wing', name: 'Twin launch rails', text: 'Add two fighters to each strike wing.', icon: 'strike' },
  { id: 'cool', name: 'Liquid cooling', text: 'Fire twice as long before overheating.', icon: 'heat' },
  { id: 'fast', name: 'Automated bays', text: 'Shorten all drone cooldowns by 30%.', icon: 'drone' },
  {
    id: 'arc',
    name: 'Arc rounds',
    text: 'Every gun hit also strikes a second target for 70% damage.',
    icon: 'arc',
  },
]
export const waves = ['First contact', 'Siege line', 'Command ship']
export const number = (n) => n.toLocaleString('en-US')
export const pad = (n) => String(n).padStart(2, '0')
