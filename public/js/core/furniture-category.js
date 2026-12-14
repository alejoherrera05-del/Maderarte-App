const icons = {SALA:'sala',SOFA:'sala',COMEDOR:'comedor',SILLA:'silla',MESA:'mesa',ALCOBA:'alcoba',INFANTIL:'infantil',OFICINA:'oficina',COMPLEMENTO:'complemento',OTRO:'otro'};
export function furnitureIcon(category) { const key=String(category||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase(); return '/assets/categories/furniture/'+(icons[key]||'otro')+'-v1.webp'; }

// Category art is only a navigation cue. A customer's photos live in Referencias.
const categoryWords = new Map(Object.entries({
  sala: 'sala', salas: 'sala', sofa: 'sala', sofas: 'sala', sofacama: 'sala', poltrona: 'sala',
  comedor: 'comedor', comedores: 'comedor', silla: 'silla', sillas: 'silla',
  mesa: 'mesa', mesas: 'mesa', alcoba: 'alcoba', cama: 'alcoba', camas: 'alcoba',
  cabecero: 'alcoba', infantil: 'infantil', cuna: 'infantil', oficina: 'oficina',
  escritorio: 'oficina', complemento: 'complemento'
}));
export function itemIcon(item) {
  for (const value of [item.category, item.description]) {
    const words = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/);
    for (const word of words) {
      const category = categoryWords.get(word);
      if (category) return furnitureIcon(category);
    }
  }
  return '/assets/icons/stack.svg';
}
