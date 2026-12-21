import csv, json, sys, re
D = sys.argv[1]; OUT = sys.argv[2]
def rows(f): return list(csv.DictReader(open(f'{D}/{f}', encoding='utf-8')))
EN = '9'
species = {int(r['id']): r for r in rows('pokemon_species.csv')}
names = {int(r['pokemon_species_id']): r for r in rows('pokemon_species_names.csv') if r['local_language_id'] == EN}
mons = {int(r['species_id']): r for r in rows('pokemon.csv') if r['is_default'] == '1'}
types = {r['id']: r['identifier'] for r in rows('types.csv')}
ptypes = {}
for r in rows('pokemon_types.csv'): ptypes.setdefault(int(r['pokemon_id']), []).append((int(r['slot']), types[r['type_id']]))
stats = {}
for r in rows('pokemon_stats.csv'): stats.setdefault(int(r['pokemon_id']), {})[int(r['stat_id'])] = int(r['base_stat'])
anames = {r['ability_id']: r['name'] for r in rows('ability_names.csv') if r['local_language_id'] == EN}
pab = {}
for r in rows('pokemon_abilities.csv'): pab.setdefault(int(r['pokemon_id']), []).append((int(r['slot']), anames.get(r['ability_id'], '?'), r['is_hidden'] == '1'))
flav = {}
for r in rows('pokemon_species_flavor_text.csv'):
    if r['language_id'] != EN: continue
    sid, v = int(r['species_id']), int(r['version_id'])
    if sid not in flav or v > flav[sid][0]: flav[sid] = (v, r['flavor_text'])
def clean(t): return re.sub(r'\s+', ' ', t.replace('\u00ad', '').replace('\f', ' ')).replace('POKéMON', 'Pokémon').strip()
out = []
for sid in sorted(species):
    s, m = species[sid], mons[sid]; pid = int(m['id'])
    e = {'n': names[sid]['name'], 'g': names[sid]['genus'], 't': [t for _, t in sorted(ptypes[pid])],
         'h': int(m['height']), 'w': int(m['weight']), 's': [stats[pid][i] for i in range(1, 7)],
         'a': [n + ('*' if hid else '') for _, n, hid in sorted(pab.get(pid, []))],
         'f': clean(flav[sid][1]) if sid in flav else '', 'gen': int(s['generation_id']), 'c': int(s['evolution_chain_id'])}
    if s['evolves_from_species_id']: e['e'] = int(s['evolves_from_species_id'])
    if s['is_legendary'] == '1': e['L'] = 1
    if s['is_mythical'] == '1': e['M'] = 1
    out.append(e)
assert len(out) == len(species) and [1 + i for i in range(len(out))] == sorted(species)
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'species; no flavor:', [o['n'] for o in out if not o['f']][:10])
