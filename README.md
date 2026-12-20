# PediCare Office — Full-Stack Pediatric Healthcare Management System

A full-stack pediatric healthcare management web application powered by **Supabase** (Postgres 17, Supabase Auth, Row-Level Security, and Edge Functions), preserving the responsive visual design of the four original PediCare Office views and adding a fifth **Admin Dashboard**.

Preview: [https://lavanya2102-create.github.io/Pedicare--system/]
Try it on

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** v18+ and **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Database Schema (One-Time Setup)
Open **Supabase Dashboard → SQL Editor → New Query**, paste the contents of `supabase/schema.sql`, and click **Run**.

### 3. Seed Demo Accounts & Clinic Data
```bash
npm run seed
```

### 4. Start the Local Server & Backend
```bash
npm start
```
Then open **[http://localhost:3000](http://localhost:3000)** in your browser.
*(The local server automatically serves `/api/clinic-auth-admin` using `.env` so Admin provisioning, role updates, password resets, and guardian self-registration work immediately.)*

### 5. Run End-to-End Tests
```bash
npm test
```

### Optional: Deploy Supabase Edge Function
The full Edge Function source is ready at `supabase/functions/clinic-auth-admin/index.ts`. Deploy it with the Supabase CLI if hosting statically:
```bash
supabase functions deploy clinic-auth-admin --no-verify-jwt
```

---

## Demo Accounts (Pre-Seeded in Supabase)

All demo accounts use password: **`PediCare123!`**  
*(You can also click the quick-fill buttons on the Login screen to populate credentials automatically.)*

| Role | Name | Email | Password | Portal Highlights |
| :--- | :--- | :--- | :--- | :--- |
| **Patient / Guardian** | Sarah Jenkins *(Guardian of Leo Jenkins)* | `sarah.j@email.com` | `PediCare123!` | Patient info editor, visit summaries, care-team messaging, growth chart, appointment booking |
| **Patient / Guardian** | Michael Thompson *(Guardian of Benjamin Thompson)* | `michael.t@email.com` | `PediCare123!` | Accesses Benjamin Thompson (`PC-6821`) records |
| **Doctor** | Dr. Aaron Smith *(Pediatrician)* | `aaron.smith@pedicare.demo` | `PediCare123!` | Patient lookup, medical history, physical examinations, prescriptions, recommendations |
| **Doctor** | Dr. Emily Thorne *(Senior Pediatrician)* | `emily.thorne@pedicare.demo` | `PediCare123!` | Pediatric wellness exams, prescriptions, and clinical notes |
| **Nurse** | Sarah Lee *(Nurse Practitioner)* | `sarah.lee@pedicare.demo` | `PediCare123!` | Live KPI stats, vitals/measurements, task checklist, schedule check-in, reports |
| **Admin** | Victoria Sterling *(Clinic Administrator)* | `admin@pedicare.demo` | `PediCare123!` | Full Admin Dashboard: patients, doctors, nurses, guardians, appointments, RBAC, and audit logs |

---

## Project Structure

```text
pedicare-site/
├── index.html               # Main application shell & responsive design stylesheet
├── package.json             # Dependencies (@supabase/supabase-js pinned) & scripts
├── server.mjs               # Local Node.js HTTP development server
├── js/
│   ├── config.js            # Public Supabase URL, publishable key, and demo accounts
│   ├── supabaseClient.js    # Supabase client initialization with session persistence
│   ├── state.js             # Reactive state store, formatters, modal & toast helpers
│   ├── api.js               # Supabase database queries, mutations, and Edge Function calls
│   ├── app.js               # Auth lifecycle, role-based routing, header/sidebar shell
│   └── views/
│       ├── patientView.js   # Patient / Parent / Guardian Portal & subpages
│       ├── doctorView.js    # Doctor Dashboard & clinical subpages
│       ├── nurseView.js     # Nurse Dashboard & workflow subpages
│       └── adminView.js     # Admin Dashboard (5th role) & clinic management subpages
└── tests/
    └── e2e-test.mjs         # Automated end-to-end Auth, RLS, and CRUD test suite
```

---

## Security & Database Architecture

- **Supabase Project:** `bsbnmjgtcgmvatnxdazh` (`https://bsbnmjgtcgmvatnxdazh.supabase.co`)
- **Database Tables (`public` schema):**
  `profiles`, `guardians`, `doctors`, `nurses`, `admins`, `patients`, `appointments`, `medical_records`, `examinations`, `vital_signs`, `prescriptions`, `visit_summaries`, `growth_records`, `messages`, `nurse_tasks`, and `audit_logs`.
- **Database-Enforced Row-Level Security (RLS):**
  - Enabled across all 16 tables in `public`.
  - Uses `SECURITY DEFINER` helper functions in the unexposed `private` schema (`private.get_my_role()`, `private.get_my_guardian_id()`, `private.is_my_patient()`, `private.is_staff_or_admin()`, `private.is_admin()`).
  - Guardians can only access their own profile and their linked children's records.
  - Self-registration (`Create Patient Account`) strictly enforces `role = 'guardian'` on the server.
  - Staff account creation, role updates, and account activation/deactivation are restricted to active Admins via the `clinic-auth-admin` Supabase Edge Function.
  - No `service_role` or secret keys are exposed in frontend code.
