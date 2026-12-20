// PediCare Office — Supabase Edge Function: clinic-auth-admin
// Handles:
//   - register_guardian (public self-registration, strictly enforces role = 'guardian')
//   - create_account (admin-only staff/guardian provisioning)
//   - toggle_active (admin-only activation/deactivation)
//   - update_role (admin-only RBAC role updates)
//   - admin_reset_password (admin-only password reset)
//
// Deploy with Supabase CLI:
//   supabase functions deploy clinic-auth-admin --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function randomCode(prefix: string, digits = 5) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return `${prefix}-${Math.floor(min + Math.random() * (max - min))}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
      Deno.env.get('SUPABASE_SECRET_KEY') ||
      '';

    if (!supabaseUrl || !serviceKey) {
      return json({ error: 'Server Supabase configuration missing.' }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const payload = await req.json();
    const action = String(payload?.action || '').trim();

    // ------------------------------------------------------------------
    // PUBLIC ACTION: Self-registration (strictly enforces role = 'guardian')
    // ------------------------------------------------------------------
    if (action === 'register_guardian') {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      const fullName = String(payload.full_name || '').trim();

      if (!email || !password || password.length < 6 || !fullName) {
        return json({ error: 'Full name, valid email, and password (6+ chars) are required.' }, 400);
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: 'guardian' },
      });
      if (createErr) return json({ error: createErr.message }, 400);

      const userId = created.user.id;
      const phone = String(payload.phone || '(555) 234-5678');

      await adminClient.from('profiles').insert({
        id: userId,
        email,
        full_name: fullName,
        role: 'guardian', // Server-enforced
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
      if (gErr) return json({ error: gErr.message }, 400);

      if (payload.patient_name) {
        const { data: firstDoc } = await adminClient.from('doctors').select('id').order('id').limit(1).maybeSingle();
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

      return json({ ok: true, user_id: userId, role: 'guardian' });
    }

    // ------------------------------------------------------------------
    // ADMIN-ONLY ACTIONS: Require valid Bearer JWT + active admin profile
    // ------------------------------------------------------------------
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return json({ error: 'Authentication token required.' }, 401);
    }

    const { data: userRes, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userRes?.user) {
      return json({ error: 'Invalid or expired authentication token.' }, 401);
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('id, full_name, role, is_active')
      .eq('id', userRes.user.id)
      .single();

    if (!actorProfile || !actorProfile.is_active || actorProfile.role !== 'admin') {
      return json({ error: 'Forbidden: active Admin role required.' }, 403);
    }

    if (action === 'create_account') {
      const role = String(payload.role || 'doctor');
      if (!['guardian', 'doctor', 'nurse', 'admin'].includes(role)) {
        return json({ error: 'Invalid role specified.' }, 400);
      }
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || 'PediCare123!');
      const fullName = String(payload.full_name || '').trim();
      const phone = String(payload.phone || '');

      if (!email || !fullName || password.length < 6) {
        return json({ error: 'Full name, email, and password (6+ chars) are required.' }, 400);
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });
      if (createErr) return json({ error: createErr.message }, 400);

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

      return json({ ok: true, user_id: userId, role });
    }

    if (action === 'toggle_active') {
      const profileId = String(payload.profile_id || '');
      const isActive = Boolean(payload.is_active);
      if (!profileId) return json({ error: 'profile_id required.' }, 400);

      const { error } = await adminClient
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return json({ error: error.message }, 400);

      await adminClient.auth.admin.updateUserById(profileId, {
        ban_duration: isActive ? 'none' : '87600h',
      });

      return json({ ok: true, profile_id: profileId, is_active: isActive });
    }

    if (action === 'update_role') {
      const profileId = String(payload.profile_id || '');
      const newRole = String(payload.new_role || '');
      if (!profileId || !['guardian', 'doctor', 'nurse', 'admin'].includes(newRole)) {
        return json({ error: 'Valid profile_id and new_role required.' }, 400);
      }

      const { error } = await adminClient
        .from('profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (error) return json({ error: error.message }, 400);

      if (newRole === 'doctor') {
        await adminClient.from('doctors').upsert(
          { profile_id: profileId, staff_code: randomCode('DOC', 4), specialty: 'Pediatrician', room_number: 'Room 204' },
          { onConflict: 'profile_id', ignoreDuplicates: true }
        );
      } else if (newRole === 'nurse') {
        await adminClient.from('nurses').upsert(
          { profile_id: profileId, staff_code: randomCode('NRS', 4), title: 'Registered Pediatric Nurse', department: 'Pediatric Care' },
          { onConflict: 'profile_id', ignoreDuplicates: true }
        );
      } else if (newRole === 'admin') {
        await adminClient.from('admins').upsert(
          { profile_id: profileId, staff_code: randomCode('ADM', 4), title: 'Clinic Administrator' },
          { onConflict: 'profile_id', ignoreDuplicates: true }
        );
      } else if (newRole === 'guardian') {
        await adminClient.from('guardians').upsert(
          { profile_id: profileId, guardian_code: randomCode('GRD', 4) },
          { onConflict: 'profile_id', ignoreDuplicates: true }
        );
      }

      return json({ ok: true, profile_id: profileId, role: newRole });
    }

    if (action === 'admin_reset_password') {
      const profileId = String(payload.profile_id || '');
      const newPassword = String(payload.new_password || '');
      if (!profileId || newPassword.length < 6) {
        return json({ error: 'Valid profile_id and new_password (6+ chars) required.' }, 400);
      }

      const { error } = await adminClient.auth.admin.updateUserById(profileId, {
        password: newPassword,
      });
      if (error) return json({ error: error.message }, 400);

      return json({ ok: true, profile_id: profileId });
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Internal server error' }, 500);
  }
});
