// A small JSON file store. One user, one machine: a database would be overkill for v1.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const EMPTY = { campaigns: {}, opportunities: {}, applications: {}, profiles: {} };

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'db.json');
    fs.mkdirSync(dir, { recursive: true });
    this.db = fs.existsSync(this.file)
      ? { ...structuredClone(EMPTY), ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }
      : structuredClone(EMPTY);
  }

  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2));
    fs.renameSync(tmp, this.file);
  }

  static id(prefix) {
    return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
  }

  list(kind) { return Object.values(this.db[kind]); }
  get(kind, id) { return this.db[kind][id] || null; }

  put(kind, obj) {
    this.db[kind][obj.id] = obj;
    this.save();
    return obj;
  }

  patch(kind, id, changes) {
    const cur = this.get(kind, id);
    if (!cur) throw Object.assign(new Error(`${kind} ${id} not found`), { status: 404 });
    return this.put(kind, { ...cur, ...changes, updatedAt: new Date().toISOString() });
  }

  remove(kind, id) {
    delete this.db[kind][id];
    this.save();
  }
}
