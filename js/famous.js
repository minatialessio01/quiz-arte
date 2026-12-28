// «Celebri»: gli artisti che riconosce anche chi non ha studiato arte, per cominciare senza scoraggiarsi.
//
// Criterio: almeno 80 edizioni di Wikipedia con una pagina sull'artista (Wikidata, 28 dicembre 2026),
// corretto a mano per un pubblico italiano: dentro Hopper, Mondrian, Turner, Hayez e Lichtenstein;
// fuori O'Keeffe, Pissarro, Ingres, Courbet e Friedrich.
// Vale solo come selezione a sé ('famous'): dentro un singolo stile gli artisti celebri sono troppo pochi.

export const FAMOUS = new Set([
  'giotto', 'van-eyck', 'botticelli', 'bosch', 'leonardo', 'durer', 'michelangelo', 'raffaello', 'tiziano',
  'bruegel', 'el-greco', 'caravaggio', 'rubens', 'velazquez', 'rembrandt', 'vermeer', 'david', 'goya',
  'turner', 'hayez', 'delacroix', 'manet', 'degas', 'cezanne', 'monet', 'renoir', 'gauguin', 'van-gogh',
  'toulouse-lautrec', 'klimt', 'munch', 'matisse', 'kandinsky', 'mondrian', 'picasso', 'modigliani',
  'chagall', 'miro', 'magritte', 'dali', 'kahlo', 'hopper', 'pollock', 'lichtenstein', 'warhol',
]);

/** Le selezioni che mescolano gli stili: 'famous' (celebri) e 'all' (tutti). */
export const isMix = (movement) => !movement || movement === 'all' || movement === 'famous';
export const mixName = (movement) => (movement === 'famous' ? 'Celebri' : 'Tutti gli stili');
