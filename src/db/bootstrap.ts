import { pool } from './index.ts';

let schemaReadyPromise: Promise<void> | null = null;

/**
 * Ensures all required PostgreSQL tables exist on a fresh database
 * (e.g. when first connecting Neon, Supabase, or Netlify DB on Netlify).
 * Uses idempotent CREATE TABLE IF NOT EXISTS so existing databases are untouched.
 */
export function ensureDatabaseSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSchemaBootstrap().catch((err) => {
      // Reset so a subsequent request can retry after transient cold-start network errors
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function runSchemaBootstrap(): Promise<void> {
  // Fast path: if the final table already exists, skip full DDL check
  const check = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass('public.system_settings') AS exists`,
  );
  if (check.rows[0]?.exists) {
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT UNIQUE,
      phone TEXT UNIQUE,
      email TEXT UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'PROMOTER',
      account_status TEXT NOT NULL DEFAULT 'ACTIVE',
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMP,
      last_login_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      device_identifier TEXT NOT NULL,
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'WEB',
      is_trusted BOOLEAN NOT NULL DEFAULT TRUE,
      last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMP,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS teams (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      area_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS supervisors (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS distributors (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      area_name TEXT NOT NULL,
      supervisor_id INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS work_schedules (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Aden',
      check_in_open_time TEXT NOT NULL DEFAULT '07:30',
      shift_start_time TEXT NOT NULL DEFAULT '08:00',
      grace_minutes INTEGER NOT NULL DEFAULT 30,
      check_out_available_time TEXT NOT NULL DEFAULT '15:00',
      work_days JSONB NOT NULL DEFAULT '[0,1,2,3,4,6]'::jsonb,
      check_in_method TEXT NOT NULL DEFAULT 'BIOMETRIC_OR_PASSWORD',
      check_out_method TEXT NOT NULL DEFAULT 'BIOMETRIC_OR_PASSWORD',
      default_target INTEGER NOT NULL DEFAULT 20,
      effective_from TEXT,
      effective_to TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS promoters (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      photo_url TEXT,
      team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
      supervisor_id INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
      schedule_id INTEGER REFERENCES work_schedules(id) ON DELETE SET NULL,
      area_name TEXT NOT NULL DEFAULT 'صنعاء — حدة والستين',
      default_target INTEGER NOT NULL DEFAULT 20,
      admin_notes TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS attendance_credentials (
      id SERIAL PRIMARY KEY,
      promoter_id INTEGER NOT NULL UNIQUE REFERENCES promoters(id) ON DELETE CASCADE,
      attendance_password_hash TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMP,
      reset_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS schedule_exceptions (
      id SERIAL PRIMARY KEY,
      promoter_id INTEGER REFERENCES promoters(id) ON DELETE CASCADE,
      team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      exception_type TEXT NOT NULL,
      override_values JSONB NOT NULL DEFAULT '{}'::jsonb,
      reason TEXT NOT NULL,
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS daily_targets (
      id SERIAL PRIMARY KEY,
      promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      target_count INTEGER NOT NULL,
      policy_version TEXT NOT NULL DEFAULT '1.0',
      created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS daily_targets_promoter_date_idx
      ON daily_targets (promoter_id, work_date);

    CREATE TABLE IF NOT EXISTS attendance_records (
      id SERIAL PRIMARY KEY,
      promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      check_in_at TIMESTAMP,
      check_in_method TEXT,
      check_in_status TEXT NOT NULL DEFAULT 'NOT_STARTED',
      check_out_at TIMESTAMP,
      check_out_method TEXT,
      attendance_result TEXT NOT NULL DEFAULT 'PENDING',
      target_snapshot INTEGER NOT NULL DEFAULT 20,
      initial_count_snapshot INTEGER NOT NULL DEFAULT 0,
      rescan_count_snapshot INTEGER NOT NULL DEFAULT 0,
      achievement_count INTEGER NOT NULL DEFAULT 0,
      achievement_percentage INTEGER NOT NULL DEFAULT 0,
      source_device_id TEXT,
      offline_submitted BOOLEAN NOT NULL DEFAULT FALSE,
      device_recorded_at TIMESTAMP,
      admin_note TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS attendance_records_promoter_date_idx
      ON attendance_records (promoter_id, work_date);

    CREATE TABLE IF NOT EXISTS outlets (
      id SERIAL PRIMARY KEY,
      outlet_code TEXT NOT NULL UNIQUE,
      owner_promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE RESTRICT,
      current_name TEXT NOT NULL,
      current_owner_name TEXT NOT NULL,
      current_owner_phone TEXT NOT NULL,
      current_distributor_id INTEGER REFERENCES distributors(id) ON DELETE SET NULL,
      current_supervisor_id INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
      current_area_text TEXT NOT NULL,
      current_availability_status TEXT NOT NULL DEFAULT 'AVAILABLE',
      current_product_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
      current_availability_source TEXT,
      current_competitor_name TEXT NOT NULL DEFAULT '',
      current_note TEXT NOT NULL DEFAULT '',
      last_scanned_at TIMESTAMP,
      last_scanned_by_promoter_id INTEGER REFERENCES promoters(id) ON DELETE SET NULL,
      latitude TEXT,
      longitude TEXT,
      location_accuracy TEXT,
      location_captured_at TIMESTAMP,
      current_status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS outlet_delegations (
      id SERIAL PRIMARY KEY,
      delegation_code TEXT NOT NULL UNIQUE,
      outlet_id INTEGER NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
      owner_promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE RESTRICT,
      assigned_promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE RESTRICT,
      assigned_by_admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      notes TEXT,
      valid_from TIMESTAMP NOT NULL,
      valid_until TIMESTAMP NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      cancelled_at TIMESTAMP,
      cancelled_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      cancellation_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS visit_photos (
      id SERIAL PRIMARY KEY,
      uuid TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      data_base64 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      uploaded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS outlet_scan_visits (
      id SERIAL PRIMARY KEY,
      uuid TEXT NOT NULL UNIQUE,
      visit_code TEXT NOT NULL UNIQUE,
      outlet_id INTEGER NOT NULL REFERENCES outlets(id) ON DELETE RESTRICT,
      scan_type TEXT NOT NULL,
      performed_by_promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE RESTRICT,
      original_owner_promoter_id INTEGER NOT NULL REFERENCES promoters(id) ON DELETE RESTRICT,
      delegation_id INTEGER REFERENCES outlet_delegations(id) ON DELETE SET NULL,
      work_date TEXT NOT NULL,
      visited_at_device TIMESTAMP NOT NULL,
      received_at_server TIMESTAMP NOT NULL DEFAULT NOW(),
      availability_status TEXT NOT NULL,
      product_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
      availability_source TEXT,
      competitor_name TEXT NOT NULL,
      distributor_id INTEGER REFERENCES distributors(id) ON DELETE SET NULL,
      supervisor_id INTEGER REFERENCES supervisors(id) ON DELETE SET NULL,
      area_text TEXT NOT NULL,
      note TEXT NOT NULL,
      photo_id INTEGER REFERENCES visit_photos(id) ON DELETE SET NULL,
      image_status TEXT NOT NULL DEFAULT 'UPLOADED',
      approval_status TEXT NOT NULL DEFAULT 'APPROVED',
      rejection_reason TEXT,
      snapshot_json JSONB NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      offline_submitted BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_values JSONB,
      new_values JSONB,
      reason TEXT,
      ip_address TEXT,
      device_id TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'INFO',
      entity_type TEXT,
      entity_id TEXT,
      read_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id SERIAL PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      value JSONB NOT NULL,
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}
