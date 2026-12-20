// PediCare Office — Netlify Serverless Function: clinic-auth-admin
// Set SUPABASE_URL and SUPABASE_SECRET_KEY in Netlify Site Settings -> Environment Variables.
// Never commit secret keys to GitHub or frontend code.

import { createClient } from '@supabase/supabase-js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

function randomCode(prefix, digits = 5) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return `${prefix}-${Math.floor(min + Math.random() * (max - min))}`;
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return respond(405, { error: 'Method Not Allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceKey) {
    return respond(500, {
      error: 'Netlify environment missing SUPABASE_URL or SUPABASE_SECRET_KEY.',
    });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let payload = {};
  try {
    payload = event.body ? JSON.parse(event.body) : {};
  } catch {
    return respond(400, { error: 'Invalid JSON body' });
  }

  const action = String(payload?.action || '').trim();

  try {
    // Public action: Guardian self-registration (server-enforced role = 'guardian')
    if (action === 'register_guardian') {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      const fullName = String(payload.full_name || '').trim();

      if (!email || !password || password.length < 6 || !fullName) {
        return respond(400, {
          error: 'Full name, valid email, and password (6+ chars) are required.',
        });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: 'guardian' },
      });
      if (createErr) return respond(400, { error: createErr.message });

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
      if (gErr) return respond(400, { error: gErr.message });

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

      return respond(200, { ok: true, user_id: userId, role: 'guardian' });
    }

    // All other actions require active Admin JWT
    const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
    const token = String(authHeader).replace(/^Bearer\s+/i, '').trim();
    if (!token) return respond(401, { error: 'Authentication token required.' });

    const { data: userRes, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userRes?.user) {
      return respond(401, { error: 'Invalid or expired authentication token.' });
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('id, full_name, role, is_active')
      .eq('id', userRes.user.id)
      .single();

    if (!actorProfile || !actorProfile.is_active || actorProfile.role !== 'admin') {
      return respond(403, { error: 'Forbidden: active Admin role required.' });
    }

    if (action === 'create_account') {
      const role = String(payload.role || 'doctor');
      if (!['guardian', 'doctor', 'nurse', 'admin'].includes(role)) {
        return respond(400, { error: 'Invalid role specified.' });
      }
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || 'PediCare123!');
      const fullName = String(payload.full_name || '').trim();
      const phone = String(payload.phone || '');

      if (!email || !fullName || password.length < 6) {
        return respond(400, { error: 'Full name, email, and password (6+ chars) are required.' });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });
      if (createErr) return respond(400, { error: createErr.message });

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
          license_number: String(payload.license_number || `MD-${Math.floor(10000 + Math.random() * 89999)}`),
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

      return respond(200, { ok: true, user_id: userId, role });
    }

    if (action === 'toggle_active') {
      const profileId = String(payload.profile_id || '');
      const isActive = Boolean(payload.is_active);
      if (!profileId) return respond(400, { error: 'profile_id required.' });

      const { error } = await adminClient
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return respond(400, { error: error.message });

      await adminClient.auth.admin.updateUserById(profileId, {
        ban_duration: isActive ? 'none' : '87600h',
      });
      return respond(200, { ok: true, profile_id: profileId, is_active: isActive });
    }

    if (action === 'update_role') {
      const profileId = String(payload.profile_id || '');
      const newRole = String(payload.new_role || '');
      if (!profileId || !['guardian', 'doctor', 'nurse', 'admin'].includes(newRole)) {
        return respond(400, { error: 'Valid profile_id and new_role required.' });
      }
      const { error } = await adminClient
        .from('profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return respond(400, { error: error.message });
      return respond(200, { ok: true, profile_id: profileId, role: newRole });
    }

    if (action === 'admin_reset_password') {
      const profileId = String(payload.profile_id || '');
      const newPassword = String(payload.new_password || '');
      if (!profileId || newPassword.length < 6) {
        return respond(400, { error: 'Valid profile_id and new_password (6+ chars) required.' });
      }
      const { error } = await adminClient.auth.admin.updateUserById(profileId, {
        password: newPassword,
      });
      if (error) return respond(400, { error: error.message });
      return respond(200, { ok: true, profile_id: profileId });
    }

    return respond(400, { error: `Unknown action: ${action}` });
  } catch (err) {
    return respond(500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
