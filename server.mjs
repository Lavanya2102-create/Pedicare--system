import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const adminClient =
  SUPABASE_URL && SUPABASE_SECRET_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const BLOCKED_PREFIXES = ['.env', '.git', 'supabase', 'scripts', 'node_modules', 'tests'];

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function randomCode(prefix, digits = 5) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return `${prefix}-${Math.floor(min + Math.random() * (max - min))}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function handleClinicAuthAdmin(req, res) {
  if (!adminClient) {
    return sendJson(res, 500, {
      error: 'Server backend missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env',
    });
  }

  let payload;
  try {
    payload = await readBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const action = String(payload?.action || '').trim();

  try {
    // Public action: Guardian self-registration (strictly forces role = 'guardian')
    if (action === 'register_guardian') {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      const fullName = String(payload.full_name || '').trim();

      if (!email || !password || password.length < 6 || !fullName) {
        return sendJson(res, 400, {
          error: 'Full name, valid email, and password (6+ chars) are required.',
        });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: 'guardian' },
      });
      if (createErr) return sendJson(res, 400, { error: createErr.message });

      const userId = created.user.id;
      const phone = String(payload.phone || '(555) 234-5678');

      await adminClient.from('profiles').insert({
        id: userId,
        email,
        full_name: fullName,
        role: 'guardian',
        phone,
        is_active: true,
      });

      const { data: guardian, error: gErr } = await adminClient
        .from('guardians')
        .insert({
          profile_id: userId,
          guardian_code: randomCode('GRD', 4),
          relationship: 'Parent / Guardian',
          phone,
          insurance_provider: String(payload.insurance_provider || 'BlueCare Health'),
          insurance_policy_number: `#BC${Math.floor(1000000 + Math.random() * 8999999)}`,
          pharmacy_name: 'CVS Pharmacy #4402',
          pharmacy_address: '123 Maple St, Springfield',
        })
        .select()
        .single();
      if (gErr) return sendJson(res, 400, { error: gErr.message });

      if (payload.patient_name) {
        const { data: firstDoc } = await adminClient
          .from('doctors')
          .select('id')
          .order('id')
          .limit(1)
          .maybeSingle();

        const { data: patient } = await adminClient
          .from('patients')
          .insert({
            patient_code: randomCode('PC', 5),
            guardian_id: guardian.id,
            primary_doctor_id: firstDoc?.id || null,
            full_name: String(payload.patient_name).trim(),
            date_of_birth: payload.patient_dob || '2020-06-15',
            gender: payload.patient_gender || 'Female',
            blood_group: payload.blood_group || 'O+',
            allergies: payload.allergies || 'None reported',
            emergency_contact_phone: phone,
            insurance_info: `${guardian.insurance_provider} - ${guardian.insurance_policy_number}`,
            pharmacy_info: `${guardian.pharmacy_name}, ${guardian.pharmacy_address}`,
          })
          .select()
          .single();

        if (patient) {
          await adminClient.from('growth_records').insert([
            { patient_id: patient.id, age_years: 2, height_in: 34.0, weight_lbs: 27.5 },
            { patient_id: patient.id, age_years: 3, height_in: 37.5, weight_lbs: 31.0 },
            { patient_id: patient.id, age_years: 4, height_in: 40.5, weight_lbs: 35.0 },
          ]);
        }
      }

      await adminClient.from('audit_logs').insert({
        actor_id: userId,
        actor_name: fullName,
        actor_role: 'guardian',
        action: 'REGISTER_GUARDIAN',
        entity_type: 'profiles',
        entity_id: userId,
        details: { email },
      });

      return sendJson(res, 200, { ok: true, user_id: userId, role: 'guardian' });
    }

    // All other actions require an active Admin JWT
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return sendJson(res, 401, { error: 'Authentication token required.' });
    }

    const { data: userRes, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userRes?.user) {
      return sendJson(res, 401, { error: 'Invalid or expired authentication token.' });
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('id, full_name, role, is_active')
      .eq('id', userRes.user.id)
      .single();

    if (!actorProfile || !actorProfile.is_active || actorProfile.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden: active Admin role required.' });
    }

    if (action === 'create_account') {
      const role = String(payload.role || 'doctor');
      if (!['guardian', 'doctor', 'nurse', 'admin'].includes(role)) {
        return sendJson(res, 400, { error: 'Invalid role specified.' });
      }
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || 'PediCare123!');
      const fullName = String(payload.full_name || '').trim();
      const phone = String(payload.phone || '');

      if (!email || !fullName || password.length < 6) {
        return sendJson(res, 400, {
          error: 'Full name, email, and password (6+ chars) are required.',
        });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });
      if (createErr) return sendJson(res, 400, { error: createErr.message });

      const userId = created.user.id;
      await adminClient.from('profiles').insert({
        id: userId,
        email,
        full_name: fullName,
        role,
        phone,
        is_active: true,
      });

      if (role === 'doctor') {
        await adminClient.from('doctors').insert({
          profile_id: userId,
          staff_code: randomCode('DOC', 4),
          specialty: String(payload.specialty || 'Pediatrician'),
          license_number: String(
            payload.license_number || `MD-${Math.floor(10000 + Math.random() * 89999)}`
          ),
          room_number: String(payload.room_number || 'Room 205'),
        });
      } else if (role === 'nurse') {
        await adminClient.from('nurses').insert({
          profile_id: userId,
          staff_code: randomCode('NRS', 4),
          title: String(payload.title || 'Registered Pediatric Nurse'),
          department: String(payload.department || 'Pediatric Care'),
          shift: String(payload.shift || 'Day Shift (7:00 AM – 3:00 PM)'),
        });
      } else if (role === 'admin') {
        await adminClient.from('admins').insert({
          profile_id: userId,
          staff_code: randomCode('ADM', 4),
          title: String(payload.title || 'Clinic Administrator'),
        });
      } else {
        await adminClient.from('guardians').insert({
          profile_id: userId,
          guardian_code: randomCode('GRD', 4),
          phone,
          insurance_provider: 'BlueCare Health',
          insurance_policy_number: `#BC${Math.floor(1000000 + Math.random() * 8999999)}`,
          pharmacy_name: 'CVS Pharmacy #4402',
          pharmacy_address: '123 Maple St, Springfield',
        });
      }

      return sendJson(res, 200, { ok: true, user_id: userId, role });
    }

    if (action === 'toggle_active') {
      const profileId = String(payload.profile_id || '');
      const isActive = Boolean(payload.is_active);
      if (!profileId) return sendJson(res, 400, { error: 'profile_id required.' });

      const { error } = await adminClient
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return sendJson(res, 400, { error: error.message });

      await adminClient.auth.admin.updateUserById(profileId, {
        ban_duration: isActive ? 'none' : '87600h',
      });

      return sendJson(res, 200, { ok: true, profile_id: profileId, is_active: isActive });
    }

    if (action === 'update_role') {
      const profileId = String(payload.profile_id || '');
      const newRole = String(payload.new_role || '');
      if (!profileId || !['guardian', 'doctor', 'nurse', 'admin'].includes(newRole)) {
        return sendJson(res, 400, { error: 'Valid profile_id and new_role required.' });
      }

      const { error } = await adminClient
        .from('profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return sendJson(res, 400, { error: error.message });

      if (newRole === 'doctor') {
        await adminClient
          .from('doctors')
          .upsert(
            {
              profile_id: profileId,
              staff_code: randomCode('DOC', 4),
              specialty: 'Pediatrician',
              room_number: 'Room 204',
            },
            { onConflict: 'profile_id', ignoreDuplicates: true }
          );
      } else if (newRole === 'nurse') {
        await adminClient
          .from('nurses')
          .upsert(
            {
              profile_id: profileId,
              staff_code: randomCode('NRS', 4),
              title: 'Registered Pediatric Nurse',
              department: 'Pediatric Care',
            },
            { onConflict: 'profile_id', ignoreDuplicates: true }
          );
      } else if (newRole === 'admin') {
        await adminClient
          .from('admins')
          .upsert(
            {
              profile_id: profileId,
              staff_code: randomCode('ADM', 4),
              title: 'Clinic Administrator',
            },
            { onConflict: 'profile_id', ignoreDuplicates: true }
          );
      } else if (newRole === 'guardian') {
        await adminClient
          .from('guardians')
          .upsert(
            {
              profile_id: profileId,
              guardian_code: randomCode('GRD', 4),
            },
            { onConflict: 'profile_id', ignoreDuplicates: true }
          );
      }

      return sendJson(res, 200, { ok: true, profile_id: profileId, role: newRole });
    }

    if (action === 'admin_reset_password') {
      const profileId = String(payload.profile_id || '');
      const newPassword = String(payload.new_password || '');
      if (!profileId || newPassword.length < 6) {
        return sendJson(res, 400, {
          error: 'Valid profile_id and new_password (6+ chars) required.',
        });
      }

      const { error } = await adminClient.auth.admin.updateUserById(profileId, {
        password: newPassword,
      });
      if (error) return sendJson(res, 400, { error: error.message });

      return sendJson(res, 200, { ok: true, profile_id: profileId });
    }

    return sendJson(res, 400, { error: `Unknown action: ${action}` });
  } catch (err) {
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // Health endpoint
  if (urlPath === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      supabaseConfigured: Boolean(SUPABASE_URL),
      adminBackendConfigured: Boolean(adminClient),
    });
  }

  // Local backend endpoint matching clinic-auth-admin Edge Function
  if (urlPath === '/api/clinic-auth-admin') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      });
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }
    handleClinicAuthAdmin(req, res);
    return;
  }

  const relativePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const firstSegment = relativePath.split('/')[0];
  if (BLOCKED_PREFIXES.includes(firstSegment)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  const safePath = path.normalize(path.join(__dirname, relativePath));
  if (!safePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.stat(safePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(safePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`PediCare Office server running at http://localhost:${PORT}`);
  console.log(
    `Admin backend (/api/clinic-auth-admin): ${adminClient ? 'ENABLED' : 'MISSING .env SECRET KEY'}`
  );
});
