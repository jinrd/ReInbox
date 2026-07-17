import db from '@/lib/db';

function normalize(value: string) {
  return value.normalize('NFC').trim().toLowerCase();
}

function isEligible(name: string) {
  return /^\d{4}$/.test(name) || name.length >= 2;
}

export function applyAutomaticTagsToItem(itemId: number | bigint, title: string) {
  const fileStem = normalize(title).replace(/\.[^.]+$/, '');
  const tags = db.prepare('SELECT id, name FROM tags WHERE auto_apply = 1').all() as Array<{ id: number; name: string }>;
  const insert = db.prepare('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)');
  let applied = 0;
  for (const tag of tags) {
    const name = normalize(tag.name);
    if (isEligible(name) && fileStem.includes(name)) applied += insert.run(itemId, tag.id).changes;
  }
  return applied;
}

export function applyTagToExistingItems(tagId: number | bigint, tagName: string) {
  const name = normalize(tagName);
  if (!isEligible(name)) return 0;
  const items = db.prepare('SELECT id, title FROM items WHERE file_id IS NOT NULL').all() as Array<{ id: number; title: string }>;
  const insert = db.prepare('INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)');
  let applied = 0;
  for (const item of items) {
    const fileStem = normalize(item.title).replace(/\.[^.]+$/, '');
    if (fileStem.includes(name)) applied += insert.run(item.id, tagId).changes;
  }
  return applied;
}
