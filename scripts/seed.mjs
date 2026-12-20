// PediCare Office — Idempotent Supabase Database Seed Script
// Uses SUPABASE_SECRET_KEY from .env (server-side only, never exposed to browser).
// Run AFTER executing supabase/schema.sql in Supabase Dashboard -> SQL Editor:
//   npm run seed

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(rootDir, '.env');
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

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env');
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'PediCare123!';

async function ensureAuthUser({ email, full_name, role, phone }) {
  const lower = email.toLowerCase();
  const { data: listRes, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw listErr;
  let user = (listRes.users || []).find((u) => (u.email || '').toLowerCase() === lower);

  if (!user) {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: lower,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name, role },
    });
    if (createErr) throw createErr;
    user = created.user;
    console.log(`   + Created auth user: ${lower} (${role})`);
  } else {
    // Ensure password & email confirmation stay synced for demo accounts
    await admin.auth.admin.updateUserById(user.id, {
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name, role },
    });
    console.log(`   = Existing auth user: ${lower} (${role})`);
  }

  const { error: profErr } = await admin.from('profiles').upsert(
    {
      id: user.id,
      email: lower,
      full_name,
      role,
      phone: phone || '',
      is_active: true,
    },
    { onConflict: 'id' }
  );
  if (profErr) throw profErr;

  return user;
}

function isoDaysAgo(daysAgo, hour = 10, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateDaysAgo(daysAgo) {
  return isoDaysAgo(daysAgo).slice(0, 10);
}

function shortLabel(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

async function seed() {
  console.log('=== PediCare Office — Seeding Supabase Database ===');
  console.log(`Target: ${SUPABASE_URL}\n`);

  // Quick check that schema has been created
  const { error: tableCheck } = await admin.from('profiles').select('id').limit(1);
  if (tableCheck) {
    console.error('\nSchema check failed:', tableCheck.message);
    console.error('Please run supabase/schema.sql first in Supabase Dashboard -> SQL Editor.');
    process.exit(1);
  }

  // 1. Auth Users & Profiles
  console.log('1. Provisioning Auth users & profiles...');
  const adminUser = await ensureAuthUser({
    email: 'admin@pedicare.demo',
    full_name: 'Victoria Sterling',
    role: 'admin',
    phone: '(555) 800-1000',
  });

  const docAaronUser = await ensureAuthUser({
    email: 'aaron.smith@pedicare.demo',
    full_name: 'Dr. Aaron Smith',
    role: 'doctor',
    phone: '(555) 800-2001',
  });

  const docEmilyUser = await ensureAuthUser({
    email: 'emily.thorne@pedicare.demo',
    full_name: 'Dr. Emily Thorne',
    role: 'doctor',
    phone: '(555) 800-2002',
  });

  const nurseSarahUser = await ensureAuthUser({
    email: 'sarah.lee@pedicare.demo',
    full_name: 'Sarah Lee, NP',
    role: 'nurse',
    phone: '(555) 800-3001',
  });

  const nurseMayaUser = await ensureAuthUser({
    email: 'maya.patel@pedicare.demo',
    full_name: 'Maya Patel, RN',
    role: 'nurse',
    phone: '(555) 800-3002',
  });

  const gSarahUser = await ensureAuthUser({
    email: 'sarah.j@email.com',
    full_name: 'Sarah Jenkins',
    role: 'guardian',
    phone: '(555) 123-4567',
  });

  const gMichaelUser = await ensureAuthUser({
    email: 'michael.t@email.com',
    full_name: 'Michael Thompson',
    role: 'guardian',
    phone: '(555) 246-8214',
  });

  const gElenaUser = await ensureAuthUser({
    email: 'elena.r@email.com',
    full_name: 'Elena Rodriguez',
    role: 'guardian',
    phone: '(555) 391-4420',
  });

  const gDavidUser = await ensureAuthUser({
    email: 'david.k@email.com',
    full_name: 'David Kim',
    role: 'guardian',
    phone: '(555) 482-7710',
  });

  const gPriyaUser = await ensureAuthUser({
    email: 'priya.n@email.com',
    full_name: 'Priya Nair',
    role: 'guardian',
    phone: '(555) 573-9025',
  });

  // 2. Role Tables (Admins, Doctors, Nurses, Guardians)
  console.log('\n2. Upserting role records (admins, doctors, nurses, guardians)...');
  await admin.from('admins').upsert(
    {
      profile_id: adminUser.id,
      staff_code: 'ADM-1001',
      title: 'Clinic Administrator',
      department: 'Executive Operations',
    },
    { onConflict: 'profile_id' }
  );

  const { data: doctorRows, error: docErr } = await admin
    .from('doctors')
    .upsert(
      [
        {
          profile_id: docAaronUser.id,
          staff_code: 'DOC-2001',
          specialty: 'Pediatrician',
          license_number: 'MD-88412',
          room_number: 'Room 201',
        },
        {
          profile_id: docEmilyUser.id,
          staff_code: 'DOC-2002',
          specialty: 'Senior Pediatrician',
          license_number: 'MD-77305',
          room_number: 'Room 202',
        },
      ],
      { onConflict: 'profile_id' }
    )
    .select();
  if (docErr) throw docErr;

  const docAaron = doctorRows.find((d) => d.staff_code === 'DOC-2001');
  const docEmily = doctorRows.find((d) => d.staff_code === 'DOC-2002');

  const { data: nurseRows, error: nErr } = await admin
    .from('nurses')
    .upsert(
      [
        {
          profile_id: nurseSarahUser.id,
          staff_code: 'NRS-3001',
          title: 'Nurse Practitioner',
          department: 'Pediatric Intake & Triage',
          shift: 'Day Shift (7:00 AM – 3:00 PM)',
        },
        {
          profile_id: nurseMayaUser.id,
          staff_code: 'NRS-3002',
          title: 'Registered Pediatric Nurse',
          department: 'Immunizations & Wellness',
          shift: 'Mid Shift (9:00 AM – 5:00 PM)',
        },
      ],
      { onConflict: 'profile_id' }
    )
    .select();
  if (nErr) throw nErr;

  const nurseSarah = nurseRows.find((n) => n.staff_code === 'NRS-3001');
  const nurseMaya = nurseRows.find((n) => n.staff_code === 'NRS-3002');

  const { data: guardianRows, error: gErr } = await admin
    .from('guardians')
    .upsert(
      [
        {
          profile_id: gSarahUser.id,
          guardian_code: 'GRD-4001',
          relationship: 'Mother',
          phone: '(555) 123-4567',
          address: '742 Evergreen Terrace, Springfield',
          insurance_provider: 'BlueCare Health',
          insurance_policy_number: '#BC9982100',
          pharmacy_name: 'CVS Pharmacy #4402',
          pharmacy_address: '123 Maple St, Springfield',
        },
        {
          profile_id: gMichaelUser.id,
          guardian_code: 'GRD-4002',
          relationship: 'Father',
          phone: '(555) 246-8214',
          address: '118 Oakridge Ave, Springfield',
          insurance_provider: 'Aetna Family Plus',
          insurance_policy_number: '#AE4410928',
          pharmacy_name: 'Walgreens #1820',
          pharmacy_address: '450 Oakridge Blvd, Springfield',
        },
        {
          profile_id: gElenaUser.id,
          guardian_code: 'GRD-4003',
          relationship: 'Mother',
          phone: '(555) 391-4420',
          address: '305 Pinecrest Ln, Springfield',
          insurance_provider: 'UnitedKids PPO',
          insurance_policy_number: '#UK7721390',
          pharmacy_name: 'CVS Pharmacy #4402',
          pharmacy_address: '123 Maple St, Springfield',
        },
        {
          profile_id: gDavidUser.id,
          guardian_code: 'GRD-4004',
          relationship: 'Father',
          phone: '(555) 482-7710',
          address: '89 Cedar Park Rd, Springfield',
          insurance_provider: 'Cigna Pediatric Care',
          insurance_policy_number: '#CG5519804',
          pharmacy_name: 'Rite Aid #332',
          pharmacy_address: '77 Cedar Ave, Springfield',
        },
        {
          profile_id: gPriyaUser.id,
          guardian_code: 'GRD-4005',
          relationship: 'Mother',
          phone: '(555) 573-9025',
          address: '612 Birchwood Ct, Springfield',
          insurance_provider: 'BlueCare Health',
          insurance_policy_number: '#BC6602145',
          pharmacy_name: 'Walgreens #1820',
          pharmacy_address: '450 Oakridge Blvd, Springfield',
        },
      ],
      { onConflict: 'profile_id' }
    )
    .select();
  if (gErr) throw gErr;

  const gSarah = guardianRows.find((g) => g.guardian_code === 'GRD-4001');
  const gMichael = guardianRows.find((g) => g.guardian_code === 'GRD-4002');
  const gElena = guardianRows.find((g) => g.guardian_code === 'GRD-4003');
  const gDavid = guardianRows.find((g) => g.guardian_code === 'GRD-4004');
  const gPriya = guardianRows.find((g) => g.guardian_code === 'GRD-4005');

  // 3. Patients (7 clinic patients — note Sarah Jenkins ONLY linked to Leo Jenkins)
  console.log('3. Upserting pediatric patients...');
  const { data: patientRows, error: pErr } = await admin
    .from('patients')
    .upsert(
      [
        {
          patient_code: 'PC-56801',
          guardian_id: gSarah.id,
          primary_doctor_id: docEmily.id,
          full_name: 'Leo Jenkins',
          date_of_birth: '2018-05-14',
          gender: 'Male',
          blood_group: 'O+',
          allergies: 'Seasonal Allergies',
          chronic_conditions: 'None',
          emergency_contact_phone: '(555) 123-4567',
          insurance_info: 'BlueCare Health - #BC9982100',
          pharmacy_info: 'CVS Pharmacy #4402, 123 Maple St, Springfield',
          last_visit_date: dateDaysAgo(14),
        },
        {
          patient_code: 'PC-6821',
          guardian_id: gMichael.id,
          primary_doctor_id: docAaron.id,
          full_name: 'Benjamin Thompson',
          date_of_birth: '2018-03-22',
          gender: 'Male',
          blood_group: 'O+',
          allergies: 'Seasonal Allergies',
          chronic_conditions: 'Mild Intermittent Asthma',
          emergency_contact_phone: '+1 555 246 8214',
          insurance_info: 'Aetna Family Plus - #AE4410928',
          pharmacy_info: 'Walgreens #1820, 450 Oakridge Blvd, Springfield',
          last_visit_date: dateDaysAgo(3),
        },
        {
          patient_code: 'PC-71042',
          guardian_id: gElena.id,
          primary_doctor_id: docAaron.id,
          full_name: 'Emma Rodriguez',
          date_of_birth: '2019-08-09',
          gender: 'Female',
          blood_group: 'A+',
          allergies: 'Peanuts (Mild)',
          chronic_conditions: 'None',
          emergency_contact_phone: '(555) 391-4420',
          insurance_info: 'UnitedKids PPO - #UK7721390',
          pharmacy_info: 'CVS Pharmacy #4402, 123 Maple St, Springfield',
          last_visit_date: dateDaysAgo(21),
        },
        {
          patient_code: 'PC-72318',
          guardian_id: gDavid.id,
          primary_doctor_id: docEmily.id,
          full_name: 'Noah Kim',
          date_of_birth: '2021-01-17',
          gender: 'Male',
          blood_group: 'B+',
          allergies: 'None reported',
          chronic_conditions: 'Eczema',
          emergency_contact_phone: '(555) 482-7710',
          insurance_info: 'Cigna Pediatric Care - #CG5519804',
          pharmacy_info: 'Rite Aid #332, 77 Cedar Ave, Springfield',
          last_visit_date: dateDaysAgo(7),
        },
        {
          patient_code: 'PC-73905',
          guardian_id: gPriya.id,
          primary_doctor_id: docEmily.id,
          full_name: 'Ava Nair',
          date_of_birth: '2020-11-03',
          gender: 'Female',
          blood_group: 'AB+',
          allergies: 'Penicillin',
          chronic_conditions: 'None',
          emergency_contact_phone: '(555) 573-9025',
          insurance_info: 'BlueCare Health - #BC6602145',
          pharmacy_info: 'Walgreens #1820, 450 Oakridge Blvd, Springfield',
          last_visit_date: dateDaysAgo(30),
        },
        {
          patient_code: 'PC-74122',
          guardian_id: gMichael.id,
          primary_doctor_id: docAaron.id,
          full_name: 'Lucas Thompson',
          date_of_birth: '2022-07-28',
          gender: 'Male',
          blood_group: 'O-',
          allergies: 'None reported',
          chronic_conditions: 'None',
          emergency_contact_phone: '+1 555 246 8214',
          insurance_info: 'Aetna Family Plus - #AE4410928',
          pharmacy_info: 'Walgreens #1820, 450 Oakridge Blvd, Springfield',
          last_visit_date: dateDaysAgo(10),
        },
        {
          patient_code: 'PC-75810',
          guardian_id: gElena.id,
          primary_doctor_id: docEmily.id,
          full_name: 'Sophia Rodriguez',
          date_of_birth: '2016-04-12',
          gender: 'Female',
          blood_group: 'A-',
          allergies: 'Dust mites',
          chronic_conditions: 'None',
          emergency_contact_phone: '(555) 391-4420',
          insurance_info: 'UnitedKids PPO - #UK7721390',
          pharmacy_info: 'CVS Pharmacy #4402, 123 Maple St, Springfield',
          last_visit_date: dateDaysAgo(42),
        },
      ],
      { onConflict: 'patient_code' }
    )
    .select();
  if (pErr) throw pErr;

  const byCode = Object.fromEntries(patientRows.map((p) => [p.patient_code, p]));
  const leo = byCode['PC-56801'];
  const ben = byCode['PC-6821'];
  const emma = byCode['PC-71042'];
  const noah = byCode['PC-72318'];
  const ava = byCode['PC-73905'];
  const lucas = byCode['PC-74122'];
  const sophia = byCode['PC-75810'];

  // 4. Appointments (8 records)
  console.log('4. Upserting appointments...');
  const { error: apptErr } = await admin.from('appointments').upsert(
    [
      {
        appointment_code: 'APT-1001',
        patient_id: ben.id,
        doctor_id: docAaron.id,
        nurse_id: nurseSarah.id,
        scheduled_at: isoDaysAgo(0, 9, 0),
        appointment_time_label: '09:00 AM',
        visit_type: 'Follow Up',
        status: 'checked_in',
        reason: 'Mild wheezing & asthma inhaler check',
      },
      {
        appointment_code: 'APT-1002',
        patient_id: leo.id,
        doctor_id: docEmily.id,
        nurse_id: nurseSarah.id,
        scheduled_at: isoDaysAgo(0, 9, 30),
        appointment_time_label: '09:30 AM',
        visit_type: 'Annual Wellness Exam',
        status: 'scheduled',
        reason: 'Routine pediatric checkup and growth review',
      },
      {
        appointment_code: 'APT-1003',
        patient_id: emma.id,
        doctor_id: docAaron.id,
        nurse_id: nurseMaya.id,
        scheduled_at: isoDaysAgo(0, 10, 0),
        appointment_time_label: '10:00 AM',
        visit_type: 'Consultation',
        status: 'in_progress',
        reason: 'Allergy management and EpiPen renewal',
      },
      {
        appointment_code: 'APT-1004',
        patient_id: noah.id,
        doctor_id: docEmily.id,
        nurse_id: nurseMaya.id,
        scheduled_at: isoDaysAgo(0, 10, 30),
        appointment_time_label: '10:30 AM',
        visit_type: 'Vaccination',
        status: 'scheduled',
        reason: 'DTaP & seasonal flu booster',
      },
      {
        appointment_code: 'APT-1005',
        patient_id: ava.id,
        doctor_id: docEmily.id,
        nurse_id: nurseSarah.id,
        scheduled_at: isoDaysAgo(0, 11, 15),
        appointment_time_label: '11:15 AM',
        visit_type: 'Vitals',
        status: 'checked_in',
        reason: 'Pre-school physical and height/weight check',
      },
      {
        appointment_code: 'APT-1006',
        patient_id: lucas.id,
        doctor_id: docAaron.id,
        nurse_id: nurseMaya.id,
        scheduled_at: isoDaysAgo(1, 14, 0),
        appointment_time_label: '02:00 PM',
        visit_type: 'Annual Wellness Exam',
        status: 'completed',
        reason: 'Toddler developmental milestone review',
      },
      {
        appointment_code: 'APT-1007',
        patient_id: sophia.id,
        doctor_id: docEmily.id,
        nurse_id: nurseSarah.id,
        scheduled_at: isoDaysAgo(2, 13, 30),
        appointment_time_label: '01:30 PM',
        visit_type: 'Consultation',
        status: 'completed',
        reason: 'Sports clearance physical',
      },
      {
        appointment_code: 'APT-1008',
        patient_id: leo.id,
        doctor_id: docEmily.id,
        nurse_id: nurseSarah.id,
        scheduled_at: isoDaysAgo(-7, 10, 30),
        appointment_time_label: '10:30 AM',
        visit_type: 'Follow Up',
        status: 'scheduled',
        reason: 'Review lab results and seasonal allergy plan',
      },
    ],
    { onConflict: 'appointment_code' }
  );
  if (apptErr) throw apptErr;

  // Seed remaining append-only tables ONLY if empty so re-running stays clean
  const { count: examCount } = await admin
    .from('examinations')
    .select('*', { count: 'exact', head: true });

  if (!examCount) {
    console.log('5. Inserting examinations...');
    await admin.from('examinations').insert([
      {
        patient_id: ben.id,
        doctor_id: docAaron.id,
        recorded_by: docAaronUser.id,
        exam_date: isoDaysAgo(0, 9, 15),
        temperature_f: 98.6,
        heart_rate_bpm: 92,
        respiratory_rate_min: 20,
        weight_kg: 21.4,
        diagnosis: 'Mild Upper Respiratory Wheezing',
        findings:
          'Patient appears well. Mild wheezing in the upper respiratory tract. No fever detected. Throat appears slightly inflamed.',
        recommendations:
          'Increase fluid intake. Rest for 48 hours. Monitor temperature every 6 hours. Follow up if wheezing persists beyond 3 days.',
      },
      {
        patient_id: leo.id,
        doctor_id: docEmily.id,
        recorded_by: docEmilyUser.id,
        exam_date: isoDaysAgo(14, 10, 0),
        temperature_f: 98.4,
        heart_rate_bpm: 88,
        respiratory_rate_min: 18,
        weight_kg: 20.8,
        diagnosis: 'Routine Annual Wellness',
        findings: 'Clear lungs bilaterally. Regular heart rhythm. Height and weight tracking along 65th percentile.',
        recommendations: 'Continue balanced nutrition, daily physical activity, and annual seasonal flu vaccine.',
      },
      {
        patient_id: emma.id,
        doctor_id: docAaron.id,
        recorded_by: docAaronUser.id,
        exam_date: isoDaysAgo(5, 11, 0),
        temperature_f: 98.8,
        heart_rate_bpm: 94,
        respiratory_rate_min: 20,
        weight_kg: 19.2,
        diagnosis: 'Seasonal Allergy Review',
        findings: 'Mild nasal congestion, no hives or respiratory distress. Lungs clear.',
        recommendations: 'Continue allergen avoidance plan and keep Epinephrine auto-injector current at school.',
      },
    ]);
  }

  const { count: medRecCount } = await admin
    .from('medical_records')
    .select('*', { count: 'exact', head: true });

  if (!medRecCount) {
    console.log('6. Inserting medical records...');
    await admin.from('medical_records').insert([
      {
        patient_id: ben.id,
        recorded_by: docAaronUser.id,
        condition_title: 'Mild Intermittent Asthma',
        record_type: 'diagnosis',
        severity: 'Mild',
        status: 'Managed',
        diagnosed_date: dateDaysAgo(180),
        notes: 'Triggered occasionally by pollen and cold air; responds well to rescue inhaler.',
      },
      {
        patient_id: ben.id,
        recorded_by: nurseSarahUser.id,
        condition_title: 'Seasonal Influenza Vaccine',
        record_type: 'immunization',
        severity: 'Normal',
        status: 'Completed',
        diagnosed_date: dateDaysAgo(45),
        notes: 'Administered left deltoid; no adverse reaction.',
      },
      {
        patient_id: ben.id,
        recorded_by: nurseSarahUser.id,
        condition_title: 'Pre-Consultation Triage Report',
        record_type: 'report',
        severity: 'Normal',
        status: 'Active',
        diagnosed_date: dateDaysAgo(0),
        notes: 'Mild cough reported by parent; SpO2 98% on room air.',
      },
      {
        patient_id: leo.id,
        recorded_by: docEmilyUser.id,
        condition_title: 'Complete Blood Count (CBC)',
        record_type: 'lab_result',
        severity: 'Normal',
        status: 'Completed',
        diagnosed_date: dateDaysAgo(12),
        notes: 'All hematology values within normal pediatric reference ranges.',
      },
      {
        patient_id: leo.id,
        recorded_by: docEmilyUser.id,
        condition_title: 'Seasonal Allergies (Pollen)',
        record_type: 'allergy',
        severity: 'Mild',
        status: 'Managed',
        diagnosed_date: dateDaysAgo(210),
        notes: 'Mild spring sneezing controlled with pediatric cetirizine PRN.',
      },
      {
        patient_id: emma.id,
        recorded_by: docAaronUser.id,
        condition_title: 'Peanut Allergy Action Plan',
        record_type: 'allergy',
        severity: 'Moderate',
        status: 'Active',
        diagnosed_date: dateDaysAgo(300),
        notes: 'School allergy form signed and up to date.',
      },
      {
        patient_id: noah.id,
        recorded_by: docEmilyUser.id,
        condition_title: 'Atopic Dermatitis (Eczema)',
        record_type: 'diagnosis',
        severity: 'Mild',
        status: 'Managed',
        diagnosed_date: dateDaysAgo(90),
        notes: 'Daily fragrance-free emollient recommended.',
      },
    ]);
  }

  const { count: vitalsCount } = await admin
    .from('vital_signs')
    .select('*', { count: 'exact', head: true });

  if (!vitalsCount) {
    console.log('7. Inserting vital signs...');
    await admin.from('vital_signs').insert([
      {
        patient_id: ben.id,
        recorded_by: nurseSarahUser.id,
        temperature_f: 98.6,
        heart_rate_bpm: 92,
        respiratory_rate_min: 20,
        bp_systolic: 108,
        bp_diastolic: 68,
        blood_pressure_text: '108/68',
        weight_kg: 21.4,
        height_cm: 119.5,
        recorded_time_label: '09:05 AM',
        notes: 'Alert and comfortable during triage.',
        recorded_at: isoDaysAgo(0, 9, 5),
      },
      {
        patient_id: leo.id,
        recorded_by: nurseSarahUser.id,
        temperature_f: 98.4,
        heart_rate_bpm: 88,
        respiratory_rate_min: 18,
        bp_systolic: 106,
        bp_diastolic: 66,
        blood_pressure_text: '106/66',
        weight_kg: 20.8,
        height_cm: 118.0,
        recorded_time_label: '09:35 AM',
        notes: 'Healthy baseline vitals.',
        recorded_at: isoDaysAgo(0, 9, 35),
      },
      {
        patient_id: emma.id,
        recorded_by: nurseMayaUser.id,
        temperature_f: 98.8,
        heart_rate_bpm: 94,
        respiratory_rate_min: 20,
        bp_systolic: 104,
        bp_diastolic: 66,
        blood_pressure_text: '104/66',
        weight_kg: 19.2,
        height_cm: 113.0,
        recorded_time_label: '10:05 AM',
        notes: 'Mild nasal congestion noted.',
        recorded_at: isoDaysAgo(0, 10, 5),
      },
      {
        patient_id: noah.id,
        recorded_by: nurseMayaUser.id,
        temperature_f: 98.5,
        heart_rate_bpm: 98,
        respiratory_rate_min: 22,
        bp_systolic: 98,
        bp_diastolic: 62,
        blood_pressure_text: '98/62',
        weight_kg: 15.6,
        height_cm: 99.0,
        recorded_time_label: '10:25 AM',
        notes: 'Ready for immunization booster.',
        recorded_at: isoDaysAgo(0, 10, 25),
      },
      {
        patient_id: ava.id,
        recorded_by: nurseSarahUser.id,
        temperature_f: 98.3,
        heart_rate_bpm: 96,
        respiratory_rate_min: 21,
        bp_systolic: 100,
        bp_diastolic: 64,
        blood_pressure_text: '100/64',
        weight_kg: 17.5,
        height_cm: 106.0,
        recorded_time_label: '11:10 AM',
        notes: 'Pre-school checkup intake complete.',
        recorded_at: isoDaysAgo(0, 11, 10),
      },
    ]);
  }

  const { count: rxCount } = await admin
    .from('prescriptions')
    .select('*', { count: 'exact', head: true });

  if (!rxCount) {
    console.log('8. Inserting prescriptions...');
    await admin.from('prescriptions').insert([
      {
        patient_id: ben.id,
        doctor_id: docAaron.id,
        prescribed_by: docAaronUser.id,
        medication_name: 'Albuterol Inhaler 90mcg',
        dosage: '90 mcg / actuation',
        instructions: '2 puffs every 4-6 hours as needed for wheezing',
        duration: '30 days PRN',
        refills: 2,
        status: 'active',
        prescribed_date: dateDaysAgo(3),
      },
      {
        patient_id: leo.id,
        doctor_id: docEmily.id,
        prescribed_by: docEmilyUser.id,
        medication_name: 'Cetirizine Pediatric Syrup 5mg/5mL',
        dosage: '5 mL (5 mg)',
        instructions: 'Take once daily in the evening during allergy season',
        duration: '30 days',
        refills: 1,
        status: 'active',
        prescribed_date: dateDaysAgo(14),
      },
      {
        patient_id: emma.id,
        doctor_id: docAaron.id,
        prescribed_by: docAaronUser.id,
        medication_name: 'EpiPen Jr Auto-Injector 0.15mg',
        dosage: '0.15 mg / dose',
        instructions: 'Emergency use only for severe allergic reactions; dial 911 immediately after use',
        duration: '12 months',
        refills: 1,
        status: 'active',
        prescribed_date: dateDaysAgo(30),
      },
      {
        patient_id: noah.id,
        doctor_id: docEmily.id,
        prescribed_by: docEmilyUser.id,
        medication_name: 'Hydrocortisone Cream 1%',
        dosage: 'Thin layer',
        instructions: 'Apply twice daily to affected dry patches for up to 7 days',
        duration: '7 days',
        refills: 0,
        status: 'completed',
        prescribed_date: dateDaysAgo(40),
      },
    ]);
  }

  const { count: visitCount } = await admin
    .from('visit_summaries')
    .select('*', { count: 'exact', head: true });

  if (!visitCount) {
    console.log('9. Inserting visit summaries...');
    const d1 = dateDaysAgo(14);
    const d2 = dateDaysAgo(75);
    const d3 = dateDaysAgo(3);
    await admin.from('visit_summaries').insert([
      {
        patient_id: leo.id,
        doctor_id: docEmily.id,
        visit_date: d1,
        date_label: shortLabel(d1),
        visit_title: 'Annual Wellness Checkup',
        provider_summary: 'Dr. Emily Thorne · Routine Exam',
        summary_details:
          'Leo is thriving and meeting all age-appropriate developmental milestones. Heart, lungs, vision, and hearing screenings are all normal.',
        care_recommendations:
          'Keep up regular outdoor play, balanced meals, and brush teeth twice daily. Next annual checkup in 12 months.',
      },
      {
        patient_id: leo.id,
        doctor_id: docEmily.id,
        visit_date: d2,
        date_label: shortLabel(d2),
        visit_title: 'Seasonal Allergy Consultation',
        provider_summary: 'Dr. Emily Thorne · Follow-up',
        summary_details: 'Reviewed mild spring nasal allergy symptoms. No ear infection or sinus tenderness.',
        care_recommendations: 'Use pediatric cetirizine on high-pollen days and rinse face after outdoor play.',
      },
      {
        patient_id: ben.id,
        doctor_id: docAaron.id,
        visit_date: d3,
        date_label: shortLabel(d3),
        visit_title: 'Respiratory & Asthma Follow-Up',
        provider_summary: 'Dr. Aaron Smith · Consultation',
        summary_details: 'Mild upper respiratory wheezing assessed; oxygen saturation normal at 98%.',
        care_recommendations: 'Use Albuterol inhaler as prescribed and monitor breathing overnight.',
      },
    ]);
  }

  const { count: growthCount } = await admin
    .from('growth_records')
    .select('*', { count: 'exact', head: true });

  if (!growthCount) {
    console.log('10. Inserting growth records...');
    await admin.from('growth_records').insert([
      { patient_id: leo.id, age_years: 2, height_in: 34.0, weight_lbs: 28.0, recorded_date: '2020-05-14' },
      { patient_id: leo.id, age_years: 3, height_in: 37.5, weight_lbs: 32.0, recorded_date: '2021-05-14' },
      { patient_id: leo.id, age_years: 4, height_in: 40.5, weight_lbs: 36.5, recorded_date: '2022-05-14' },
      { patient_id: leo.id, age_years: 5, height_in: 43.2, weight_lbs: 41.0, recorded_date: '2023-05-14' },
      { patient_id: leo.id, age_years: 6, height_in: 46.0, weight_lbs: 45.8, recorded_date: '2024-05-14' },
      { patient_id: ben.id, age_years: 2, height_in: 33.8, weight_lbs: 27.5, recorded_date: '2020-03-22' },
      { patient_id: ben.id, age_years: 3, height_in: 37.0, weight_lbs: 31.8, recorded_date: '2021-03-22' },
      { patient_id: ben.id, age_years: 4, height_in: 40.0, weight_lbs: 35.9, recorded_date: '2022-03-22' },
      { patient_id: ben.id, age_years: 5, height_in: 42.9, weight_lbs: 40.2, recorded_date: '2023-03-22' },
      { patient_id: ben.id, age_years: 6, height_in: 45.6, weight_lbs: 44.5, recorded_date: '2024-03-22' },
    ]);
  }

  const { count: msgCount } = await admin
    .from('messages')
    .select('*', { count: 'exact', head: true });

  if (!msgCount) {
    console.log('11. Inserting messages...');
    await admin.from('messages').insert([
      {
        patient_id: leo.id,
        sender_id: docEmilyUser.id,
        recipient_id: gSarahUser.id,
        sender_name: 'Dr. Emily Thorne',
        recipient_name: 'Sarah Jenkins',
        subject: 'Follow-up on Lab Results',
        body: "Hello Sarah, I've reviewed Leo's recent blood work and everything looks excellent. No changes needed to his current routine.",
        is_read: false,
      },
      {
        patient_id: leo.id,
        sender_id: nurseSarahUser.id,
        recipient_id: gSarahUser.id,
        sender_name: 'Sarah Lee, NP',
        recipient_name: 'Sarah Jenkins',
        subject: 'Upcoming Wellness Visit Reminder',
        body: "Please arrive 10 minutes early for Leo's scheduled visit so we can complete height, weight, and vitals.",
        is_read: true,
      },
      {
        patient_id: ben.id,
        sender_id: docAaronUser.id,
        recipient_id: gMichaelUser.id,
        sender_name: 'Dr. Aaron Smith',
        recipient_name: 'Michael Thompson',
        subject: 'Asthma Action Plan Update',
        body: 'Hi Michael, I updated Benjamin’s inhaler refill instructions. Reach out if nighttime coughing increases.',
        is_read: false,
      },
    ]);
  }

  const { count: taskCount } = await admin
    .from('nurse_tasks')
    .select('*', { count: 'exact', head: true });

  if (!taskCount) {
    console.log('12. Inserting nurse tasks...');
    await admin.from('nurse_tasks').insert([
      {
        nurse_id: nurseSarah.id,
        patient_id: ben.id,
        title: 'Recheck temperature & SpO2 for Benjamin Thompson (Room 201)',
        priority: 'high',
        is_completed: false,
      },
      {
        nurse_id: nurseSarah.id,
        patient_id: leo.id,
        title: 'Verify insurance card on arrival for Leo Jenkins',
        priority: 'normal',
        is_completed: false,
      },
      {
        nurse_id: nurseMaya.id,
        patient_id: noah.id,
        title: 'Prepare DTaP & seasonal flu vaccines for Noah Kim',
        priority: 'high',
        is_completed: false,
      },
      {
        nurse_id: nurseSarah.id,
        patient_id: ava.id,
        title: 'Complete pre-school growth chart printout for Ava Nair',
        priority: 'normal',
        is_completed: true,
      },
      {
        nurse_id: nurseMaya.id,
        patient_id: emma.id,
        title: 'Confirm EpiPen school form signature for Emma Rodriguez',
        priority: 'urgent',
        is_completed: false,
      },
    ]);
  }

  // Ensure audit_logs has clear seed summary entry too
  const { count: logCount } = await admin
    .from('audit_logs')
    .select('*', { count: 'exact', head: true });

  if ((logCount || 0) < 10) {
    console.log('13. Adding initial compliance audit entries...');
    await admin.from('audit_logs').insert([
      {
        actor_id: adminUser.id,
        actor_name: 'Victoria Sterling',
        actor_role: 'admin',
        action: 'SYSTEM_SEED_COMPLETE',
        entity_type: 'system',
        entity_id: 'pedicare-v1',
        details: { patients: patientRows.length, doctors: doctorRows.length, nurses: nurseRows.length },
      },
    ]);
  }

  console.log('\n=== SEED COMPLETE! ===');
  console.log('Demo accounts (all use password PediCare123!):');
  console.log('  Patient / Guardian : sarah.j@email.com');
  console.log('  Doctor             : aaron.smith@pedicare.demo');
  console.log('  Nurse              : sarah.lee@pedicare.demo');
  console.log('  Admin              : admin@pedicare.demo');
}

seed().catch((err) => {
  console.error('\nSeed failed:', err);
  process.exit(1);
});
