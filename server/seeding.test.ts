import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isMissingSchemaError, runSupabaseBaselineSeed } from './repository';
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, unknown>;

interface MockCallLog {
  table: string;
  op: 'select' | 'upsert';
  options?: { onConflict?: string; ignoreDuplicates?: boolean };
  count?: number;
}

function createMockSupabase(options?: {
  initialTables?: Record<string, Row[]>;
  failTable?: { table: string; op: 'select' | 'upsert'; error: { code?: string; message: string } };
}) {
  const tables: Record<string, Row[]> = {
    infrastructure_locations: [],
    drainage_edges: [],
    user_reports: [],
    maintenance_records: [],
    app_settings: [],
    ...(options?.initialTables ?? {}),
  };
  const calls: MockCallLog[] = [];

  const client = {
    from(table: string) {
      return {
        select(_cols: string) {
          return {
            async limit(n: number) {
              calls.push({ table, op: 'select' });
              if (options?.failTable?.table === table && options.failTable.op === 'select') {
                return { data: null, error: options.failTable.error };
              }
              return { data: (tables[table] ?? []).slice(0, n), error: null };
            },
          };
        },
        async upsert(
          payload: Row | Row[],
          opts?: { onConflict?: string; ignoreDuplicates?: boolean },
        ) {
          const rows = Array.isArray(payload) ? payload : [payload];
          calls.push({ table, op: 'upsert', options: opts, count: rows.length });
          if (options?.failTable?.table === table && options.failTable.op === 'upsert') {
            return { error: options.failTable.error };
          }
          const key = opts?.onConflict ?? 'id';
          const list = (tables[table] ??= []);
          for (const row of rows) {
            const exists = list.some((existing) => existing[key] === row[key]);
            if (!exists) {
              list.push({ ...row });
            } else if (!opts?.ignoreDuplicates) {
              const idx = list.findIndex((existing) => existing[key] === row[key]);
              list[idx] = { ...row };
            }
          }
          return { error: null };
        },
      };
    },
  };

  return { client: client as unknown as SupabaseClient, tables, calls };
}

describe('isMissingSchemaError', () => {
  it('detects PostgREST PGRST205 and Postgres 42P01 missing table errors', () => {
    assert.equal(
      isMissingSchemaError({
        code: 'PGRST205',
        message: "Could not find the table 'public.infrastructure_locations' in the schema cache",
      }),
      true,
    );
    assert.equal(
      isMissingSchemaError({
        code: '42P01',
        message: 'relation "public.infrastructure_locations" does not exist',
      }),
      true,
    );
    assert.equal(isMissingSchemaError({ code: '42501', message: 'permission denied' }), false);
    assert.equal(isMissingSchemaError({ code: '23505', message: 'duplicate key value' }), false);
  });
});

describe('runSupabaseBaselineSeed', () => {
  it('returns schema_missing cleanly when infrastructure_locations is absent in schema cache', async () => {
    const mock = createMockSupabase({
      failTable: {
        table: 'infrastructure_locations',
        op: 'select',
        error: {
          code: 'PGRST205',
          message: "Could not find the table 'public.infrastructure_locations' in the schema cache",
        },
      },
    });

    const result = await runSupabaseBaselineSeed(mock.client);
    assert.equal(result.status, 'schema_missing');
    assert.match(result.errorMessage, /infrastructure_locations/);
    assert.equal(mock.calls.filter((c) => c.op === 'upsert').length, 0);
  });

  it('seeds baseline data once with ignoreDuplicates and never duplicates or overwrites on repeat runs', async () => {
    const mock = createMockSupabase();

    const first = await runSupabaseBaselineSeed(mock.client);
    assert.deepEqual(first, { status: 'ready', seededLocations: 14 });
    assert.equal(mock.tables.infrastructure_locations.length, 14);
    assert.equal(mock.tables.drainage_edges.length, 14);
    assert.equal(mock.tables.user_reports.length, 5);
    assert.equal(mock.tables.maintenance_records.length, 4);
    assert.equal(mock.tables.app_settings.length, 1);

    // Confirm every upsert uses ignoreDuplicates: true
    for (const call of mock.calls.filter((c) => c.op === 'upsert')) {
      assert.equal(call.options?.ignoreDuplicates, true);
    }

    // Simulate an operator modifying an existing location record
    mock.tables.infrastructure_locations[0].condition_defect_index = 12;
    mock.tables.infrastructure_locations[0].notes = 'Cleaned by field crew';

    const second = await runSupabaseBaselineSeed(mock.client);
    assert.deepEqual(second, { status: 'already_seeded', existingLocations: 14 });
    assert.equal(mock.tables.infrastructure_locations.length, 14);
    assert.equal(mock.tables.infrastructure_locations[0].condition_defect_index, 12);
    assert.equal(mock.tables.infrastructure_locations[0].notes, 'Cleaned by field crew');

    // No duplicate IDs or codes
    const ids = new Set(mock.tables.infrastructure_locations.map((r) => r.id));
    const codes = new Set(mock.tables.infrastructure_locations.map((r) => r.code));
    assert.equal(ids.size, 14);
    assert.equal(codes.size, 14);
  });

  it('surfaces actionable RLS/permission guidance when write access is denied', async () => {
    const mock = createMockSupabase({
      failTable: {
        table: 'infrastructure_locations',
        op: 'upsert',
        error: {
          code: '42501',
          message: 'new row violates row-level security policy for table "infrastructure_locations"',
        },
      },
    });

    await assert.rejects(
      () => runSupabaseBaselineSeed(mock.client),
      /SUPABASE_SECRET_KEY/,
    );
  });
});
