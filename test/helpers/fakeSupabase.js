/* Cliente Supabase en memoria para las pruebas. No abre red. */

function clone(row) {
  return JSON.parse(JSON.stringify(row));
}

function createFakeSupabase(initial, options) {
  const tables = {
    cartas: [],
    cartas_reserva: [],
    correos_bloqueados: [],
    notas: []
  };
  if (initial) {
    Object.keys(initial).forEach((name) => {
      tables[name] = (initial[name] || []).map(clone);
    });
  }
  const unique = !options || options.unique !== false;
  const calls = [];
  let seq = 1;

  function rowsOf(table) {
    if (!tables[table]) tables[table] = [];
    return tables[table];
  }

  function conflicto(table, row, others) {
    if (!unique) return null;
    const cols = table === 'cartas'
      ? ['recibe_carta_id', 'recibe_reserva_id', 'destino_carta_id']
      : table === 'cartas_reserva'
        ? ['usada_en_carta_id']
        : [];
    for (const col of cols) {
      if (row[col] == null) continue;
      if (others.some((o) => o[col] === row[col])) return col;
    }
    return null;
  }

  function errorUnico(col) {
    return { code: '23505', message: `duplicate key value violates unique constraint "${col}"` };
  }

  class Query {
    constructor(table) {
      this.table = table;
      this.op = 'select';
      this.filters = [];
      this._select = '*';
      this._head = false;
      this._limit = null;
      this._payload = null;
      this._single = null;
      this._p = null;
    }

    select(cols, opts) {
      this._select = cols || '*';
      if (opts && opts.head) this._head = true;
      return this;
    }

    insert(row) { this.op = 'insert'; this._payload = row; return this; }
    update(row) { this.op = 'update'; this._payload = row; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(col, val) { this.filters.push(['eq', col, val]); return this; }
    in(col, vals) { this.filters.push(['in', col, vals]); return this; }
    is(col, val) { this.filters.push(['is', col, val]); return this; }
    not(col, op, val) { this.filters.push(['not', col, op, val]); return this; }
    order() { return this; }
    limit(n) { this._limit = n; return this; }
    maybeSingle() { this._single = 'maybe'; return this._promise(); }
    single() { this._single = 'single'; return this._promise(); }
    then(resolve, reject) { return this._promise().then(resolve, reject); }

    _promise() {
      if (!this._p) this._p = this.exec();
      return this._p;
    }

    matches(row) {
      return this.filters.every((filter) => {
        const [op, col, val] = filter;
        if (op === 'eq') return row[col] === val;
        if (op === 'in') return Array.isArray(val) && val.includes(row[col]);
        if (op === 'is') {
          if (val == null) return row[col] == null;
          return row[col] === val;
        }
        if (op === 'not') {
          const innerOp = filter[2];
          const innerVal = filter[3];
          if (innerOp === 'is') {
            if (innerVal == null) return row[col] != null;
            return row[col] !== innerVal;
          }
          return false;
        }
        return false;
      });
    }

    project(row) {
      if (!this._select || this._select === '*') return clone(row);
      const out = {};
      String(this._select).split(',').forEach((part) => {
        const col = part.trim();
        if (col) out[col] = row[col];
      });
      return out;
    }

    async exec() {
      calls.push({ table: this.table, op: this.op, payload: this._payload ? clone(this._payload) : null });
      const rows = rowsOf(this.table);

      if (this.op === 'select' && this._head) {
        return { data: null, count: rows.filter((r) => this.matches(r)).length, error: null };
      }

      if (this.op === 'select') {
        let found = rows.filter((r) => this.matches(r)).map((r) => this.project(r));
        if (this._limit != null) found = found.slice(0, this._limit);
        if (this._single === 'maybe') return { data: found[0] || null, error: null };
        if (this._single === 'single') {
          if (!found[0]) return { data: null, error: { message: 'no rows' } };
          return { data: found[0], error: null };
        }
        return { data: found, error: null };
      }

      if (this.op === 'insert') {
        const row = clone(this._payload || {});
        if (!row.id) row.id = `id_${seq++}`;
        const col = conflicto(this.table, row, rows);
        if (col) return { data: null, error: errorUnico(col) };
        rows.push(row);
        const data = this.project(row);
        if (this._single) return { data, error: null };
        return { data: [data], error: null };
      }

      if (this.op === 'update') {
        const found = rows.filter((r) => this.matches(r));
        for (const row of found) {
          const next = Object.assign({}, row, this._payload || {});
          const col = conflicto(this.table, next, rows.filter((r) => r !== row));
          if (col) return { data: null, error: errorUnico(col) };
        }
        found.forEach((row) => Object.assign(row, this._payload || {}));
        const data = found.map((r) => this.project(r));
        if (this._single === 'maybe') return { data: data[0] || null, error: null };
        if (this._single === 'single') return { data: data[0] || null, error: data[0] ? null : { message: 'no rows' } };
        return { data, error: null };
      }

      if (this.op === 'delete') {
        for (let i = rows.length - 1; i >= 0; i--) {
          if (this.matches(rows[i])) rows.splice(i, 1);
        }
        return { data: null, error: null };
      }

      return { data: null, error: { message: 'operación no soportada' } };
    }
  }

  return {
    from(table) { return new Query(table); },
    tables,
    calls
  };
}

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; }
  };
}

module.exports = { createFakeSupabase, mockRes };
