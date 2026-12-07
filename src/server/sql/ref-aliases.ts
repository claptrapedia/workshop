/**
 * Names the pages use for an enemy, location or mission that the Library calls something else.
 * A drop source or a mission's enemy written with the left name is looked up as the right name(s),
 * so the drafts keep the pages' wording and need no re-approval. Checked by the operator
 * (2026-12-07). Matching ignores case.
 */
export const REF_ALIASES: Record<'enemy' | 'location' | 'mission', Record<string, string[]>> = {
  enemy: {
    'crawmerax': ['Crawmerax the Invincible'],
    'commandant steele-trap': ['Comandant Steele-Trap'],
    'kyros': ['Commander Kyros'],
    'typhon': ['Commander Typhon'],
    'commander ajax': ['Ajax'],
    'dr. ned': ['Ned'],
    'undead dr. ned': ['Undead Ned'],
    'ned-trap': ['Dr. Ned-Trap'],
    'mr. shank': ['Shank'],
    'pumpkinhead': ['Pumpkin Head'],
    'chemical trooper': ['Lance Chemical Trooper'],
    'shock trooper': ['Lance Shock Trooper'],
    'pyro': ['Lance Pyro'],
    'bandit raiders': ['Bandit Raider'],
    'psychos': ['Psycho'],
    'moe & marley': ['Moe', 'Marley'],
  },
  location: {
    'salt flats': ['The Salt Flats'],
    'scorched snake canyon': ['Scorched Snake Canyon Entrance'],
    'dahl headland': ['Dahl Headland Electrical Station'],
  },
  mission: {
    'cod: corporal': ['Circle of Duty: Corporal'],
  },
}

/** The names to look up for a name the pages use: the Library's names when it has an alias, else the name itself. */
export function namesFor(kind: 'enemy' | 'location' | 'mission', name: string): string[] {
  return REF_ALIASES[kind][name.trim().toLowerCase()] ?? [name]
}
