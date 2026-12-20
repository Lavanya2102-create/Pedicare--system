// PediCare Office v2.0 — Main Application Controller

import { supabase } from './supabaseClient.js';
import { DEMO_ACCOUNTS } from './config.js';
import {
  state,
  $,
  escapeHtml,
  toast,
  showFormModal,
  getInitials,
} from './state.js';
import {
  callClinicEdgeFunction,
  fetchCurrentUserProfile,
  loadDashboardData,
  getSelectedPatient,
} from './api.js';
import {
  renderPatientDashboardContent,
  registerPatientPortalActions,
} from './views/patientView.js';
import {
  renderDoctorDashboardContent,
  registerDoctorActions,
} from './views/doctorView.js';
import {
  renderNurseDashboardContent,
  registerNurseActions,
} from './views/nurseView.js';
import {
  renderAdminDashboardContent,
  registerAdminActions,
} from './views/adminView.js';

window.pedicare = window.pedicare || {};

const ICONS = {
  Dashboard: '▦',
  'My Information': '♟',
  'Visit Summaries': '▧',
  Messages: '✉',
  'Find Patient': '⌕',
  'Patient History': '▤',
  'Physical Examination': '♧',
  Prescription: '✎',
  Measurements: '♡',
  'Health Info': '♢',
  Reports: '▥',
  Patients: '♟',
  Doctors: '✚',
  Nurses: '♡',
  Guardians: '♢',
  Appointments: '▦',
  'Roles & Permissions': '🛡',
  'Audit Logs': '▤',
};

const ROLE_COLORS = {
  guardian: '#0d9488',
  doctor: '#2563eb',
  nurse: '#7c3aed',
  admin: '#d97706',
};

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme === 'dark' ? 'dark' : 'light');
}

function renderLogo() {
  return `
    <div class="brand">
      <span class="logo">✚</span>
      <span class="brand-meta">
        <span>PediCare Office</span>
        <small>Pediatric Care Suite</small>
      </span>
    </div>
  `;
}

function getNotificationItems() {
  const items = [];
  const unreadMsgs = state.messages.filter((m) => !m.is_read && m.sender_id !== state.profile?.id);
  unreadMsgs.slice(0, 4).forEach((m) => {
    items.push({
      title: `✉ ${m.subject}`,
      sub: `From ${m.sender_name}`,
      action:
        state.profile?.role === 'guardian'
          ? "window.pedicare.navigate('messages')"
          : "window.pedicare.toggleNotif(false)",
    });
  });

  if (['nurse', 'admin', 'doctor'].includes(state.profile?.role)) {
    const openTasks = state.nurseTasks.filter((t) => !t.is_completed);
    openTasks.slice(0, 3).forEach((t) => {
      items.push({
        title: `✓ ${t.title}`,
        sub: `Priority: ${(t.priority || 'normal').toUpperCase()}`,
        action:
          state.profile?.role === 'nurse'
            ? "window.pedicare.navigate('dashboard')"
            : "window.pedicare.toggleNotif(false)",
      });
    });
  }
  return items;
}

function renderHeader(name, sub) {
  const roleLabel =
    state.profile?.role === 'guardian'
      ? 'Patient Portal'
      : state.profile?.role === 'doctor'
      ? 'Doctor Portal'
      : state.profile?.role === 'nurse'
      ? 'Nurse Portal'
      : 'Admin Console';

  const notifs = getNotificationItems();
  const notifCount = notifs.length;

  return `
    <header class="top">
      <div class="top-left">
        <button class="icon-btn mobile-toggle" title="Menu" onclick="window.pedicare.toggleSidebar()">☰</button>
        ${renderLogo()}
        <span class="header-divider"></span>
        <span class="portal-pill">${escapeHtml(roleLabel)}</span>
      </div>
      <div class="userbox">
        <div class="user-chip">
          <div class="avatar">${escapeHtml(getInitials(name))}</div>
          <div class="user-chip-text">
            <strong>${escapeHtml(name)}</strong>
            <small>${escapeHtml(sub)}</small>
          </div>
        </div>
        <button class="icon-btn" title="Refresh live data" onclick="window.pedicare.refreshLiveData()">
          <span class="${state.refreshing ? 'spin' : ''}">↻</span>
        </button>
        <button class="icon-btn" title="Toggle Dark / Light Theme" onclick="window.pedicare.toggleTheme()">
          ${state.theme === 'dark' ? '☀' : '☾'}
        </button>
        <button class="icon-btn" title="Change Password" onclick="window.pedicare.openChangePasswordModal()">🔑</button>
        <div class="notif-wrap">
          <button class="icon-btn" title="Notifications" onclick="window.pedicare.toggleNotif()">
            🔔${notifCount > 0 ? `<span class="notif-dot">${notifCount}</span>` : ''}
          </button>
          ${
            state.notifOpen
              ? `<div class="notif-panel">
                  <div class="row" style="margin-bottom:6px">
                    <strong style="font-size:13.5px">Notifications (${notifCount})</strong>
                    <button class="ghost sm" onclick="window.pedicare.toggleNotif(false)">✕</button>
                  </div>
                  ${
                    notifCount
                      ? notifs
                          .map(
                            (n) => `<div class="notif-item" onclick="${n.action}">
                              <strong>${escapeHtml(n.title)}</strong>
                              <small>${escapeHtml(n.sub)}</small>
                            </div>`
                          )
                          .join('')
                      : '<p style="font-size:12.5px;color:var(--muted);margin:10px 0 4px">You are all caught up — no pending alerts.</p>'
                  }
                </div>`
              : ''
          }
        </div>
        <button class="sm" onclick="window.pedicare.logout()">⇥ Logout</button>
      </div>
    </header>
  `;
}

function toPageSlug(label) {
  return label
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function getNavBadge(label) {
  if (label === 'Messages') {
    const c = state.messages.filter((m) => !m.is_read && m.sender_id !== state.profile?.id).length;
    return c > 0 ? String(c) : '';
  }
  if (label === 'Appointments') return state.appointments.length ? String(state.appointments.length) : '';
  if (label === 'Patients') return state.patients.length ? String(state.patients.length) : '';
  if (label === 'Audit Logs') return state.auditLogs.length ? String(state.auditLogs.length) : '';
  if (label === 'Reports') {
    const open = state.nurseTasks.filter((t) => !t.is_completed).length;
    return open > 0 ? String(open) : '';
  }
  return '';
}

function renderSidebar(items) {
  const role = state.profile?.role || 'guardian';
  const sectionLabel =
    role === 'admin'
      ? 'Clinic Management'
      : role === 'doctor'
      ? 'Clinical Workspace'
      : role === 'nurse'
      ? 'Care Flow'
      : 'Family Portal';

  return `
    <div class="sidebar-overlay ${state.sidebarOpen ? 'open' : ''}" onclick="window.pedicare.toggleSidebar(false)"></div>
    <aside class="sidebar ${state.sidebarOpen ? 'open' : ''}">
      <div class="sidebar-section">${escapeHtml(sectionLabel)}</div>
      ${items
        .map((label, i) => {
          const slug = toPageSlug(label);
          const isActive = state.page === slug || (!state.page && i === 0);
          const badge = getNavBadge(label);
          return `<button class="navitem ${isActive ? 'active' : ''}" onclick="window.pedicare.navigate('${slug}')">
            <span class="ico">${ICONS[label] || '▦'}</span>
            <span>${escapeHtml(label)}</span>
            ${badge ? `<span class="nav-badge">${escapeHtml(badge)}</span>` : ''}
          </button>`;
        })
        .join('')}
      <div class="sidebar-footer">
        <button class="navitem" onclick="window.pedicare.logout()">
          <span class="ico">⇥</span>
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  `;
}

function renderLoginView() {
  return `
    <div class="login-page">
      <header class="top">
        <div class="top-left">
          ${renderLogo()}
          <span class="header-divider"></span>
          <span class="portal-pill">Live Supabase Cloud</span>
        </div>
        <button class="icon-btn" title="Toggle Dark / Light Theme" onclick="window.pedicare.toggleTheme()">
          ${state.theme === 'dark' ? '☀' : '☾'}
        </button>
      </header>
      <main class="login-main">
        <div class="welcome">
          <div class="hero-badge"><span class="hero-dot"></span> Postgres 17 · Row-Level Security Active</div>
          <h1>Modern Care for<br><span>Growing Families.</span></h1>
          <p>A unified, secure pediatric healthcare workspace connecting parents, pediatricians, nurses, and clinic administrators in real time.</p>
          <div class="hero-metrics">
            <div class="hero-metric"><strong>4 Roles</strong><small>RBAC Secured</small></div>
            <div class="hero-metric"><strong>16 Tables</strong><small>RLS Enforced</small></div>
            <div class="hero-metric"><strong>Live Audit</strong><small>Full Compliance</small></div>
          </div>
        </div>
        <section class="login-card">
          <h2>Sign in to PediCare Office</h2>
          <p class="card-sub">Access your authorized role dashboard with encrypted Supabase Auth.</p>
          <form id="loginForm">
            <div class="field">
              <label for="email">Email Address</label>
              <input id="email" type="email" placeholder="you@pedicare.demo" required autocomplete="email">
            </div>
            <div class="field">
              <label for="password">Password</label>
              <div class="pw-wrap">
                <input id="password" type="password" placeholder="Enter your password" required autocomplete="current-password" style="padding-right:64px">
                <button type="button" class="pw-toggle" onclick="window.pedicare.toggleLoginPassword()">Show</button>
              </div>
            </div>
            <div class="field">
              <label for="role">Portal View</label>
              <select id="role">
                <option value="guardian">Patient / Parent / Guardian</option>
                <option value="doctor">Doctor (Pediatrician)</option>
                <option value="nurse">Nurse / Nurse Practitioner</option>
                <option value="admin">Admin Console</option>
              </select>
            </div>
            <button class="primary" id="loginSubmitBtn" type="submit">Sign In →</button>
          </form>
          <div class="separator">OR</div>
          <button class="outline" style="width:100%" onclick="window.pedicare.openRegisterGuardianModal()">＋ Create Patient / Parent Account</button>
          <div class="hint">
            <strong style="display:block;margin-bottom:4px">Quick Demo Autofill <small style="font-weight:500;color:var(--muted)">(Password: PediCare123!)</small></strong>
            <div class="demo-grid">
              ${DEMO_ACCOUNTS.map(
                (acc, idx) =>
                  `<button type="button" class="demo-btn" onclick="window.pedicare.fillDemoAccount(${idx})">
                    <span class="dot" style="background:${ROLE_COLORS[acc.role] || '#2563eb'}"></span>
                    <span>${escapeHtml(acc.label.split(' (')[0].split(' /')[0])}</span>
                  </button>`
              ).join('')}
            </div>
          </div>
          <div style="text-align:center;margin-top:16px">
            <button type="button" class="ghost sm" style="color:var(--blue-soft)" onclick="window.pedicare.openForgotPasswordModal()">Forgot Password?</button>
          </div>
        </section>
      </main>
      <footer class="login-footer">
        <div><strong>🛡 End-to-End RLS Security</strong><small>Family records strictly isolated per guardian.</small></div>
        <div><strong>✚ Multi-Role Clinical Suite</strong><small>Patient, Doctor, Nurse &amp; Admin portals.</small></div>
        <div><strong>🔒 Immutable Audit Trail</strong><small>Every clinical &amp; admin action logged.</small></div>
      </footer>
    </div>
  `;
}

function getHeaderSubtitle() {
  if (!state.profile) return '';
  if (state.profile.role === 'guardian') {
    const pt = getSelectedPatient();
    return pt ? `Guardian of ${pt.full_name}` : state.guardians[0]?.relationship || 'Parent / Guardian';
  }
  if (state.profile.role === 'doctor') {
    const doc = state.doctors.find((d) => d.profile_id === state.profile.id);
    return doc?.specialty || 'Pediatrician';
  }
  if (state.profile.role === 'nurse') {
    const nurse = state.nurses.find((n) => n.profile_id === state.profile.id);
    return nurse?.title || 'Nurse Practitioner';
  }
  if (state.profile.role === 'admin') {
    const adm = state.admins.find((a) => a.profile_id === state.profile.id);
    return adm?.title || 'Clinic Administrator';
  }
  return '';
}

export function renderApp() {
  applyTheme();
  const root = $('#root');
  if (!root) return;

  if (!state.session || !state.profile || state.role === 'login') {
    root.innerHTML = renderLoginView();
    const loginForm = $('#loginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', handleLoginSubmit);
    }
    return;
  }

  const role = state.profile.role;
  const headerHtml = renderHeader(state.profile.full_name, getHeaderSubtitle());

  let sidebarItems = [];
  let mainContentHtml = '';

  if (role === 'guardian') {
    sidebarItems = ['Dashboard', 'My Information', 'Visit Summaries', 'Messages'];
    mainContentHtml = renderPatientDashboardContent();
  } else if (role === 'doctor') {
    sidebarItems = ['Dashboard', 'Find Patient', 'Patient History', 'Physical Examination', 'Prescription'];
    mainContentHtml = renderDoctorDashboardContent();
  } else if (role === 'nurse') {
    sidebarItems = ['Dashboard', 'Find Patient', 'Measurements', 'Health Info', 'Patient History', 'Reports'];
    mainContentHtml = renderNurseDashboardContent();
  } else if (role === 'admin') {
    sidebarItems = [
      'Dashboard',
      'Patients',
      'Doctors',
      'Nurses',
      'Guardians',
      'Appointments',
      'Roles & Permissions',
      'Audit Logs',
    ];
    mainContentHtml = renderAdminDashboardContent();
  }

  root.innerHTML = `
    <div class="shell">
      ${headerHtml}
      <div class="app">
        ${renderSidebar(sidebarItems)}
        <main class="content">
          ${mainContentHtml}
        </main>
      </div>
    </div>
  `;

  const childSelect = $('#guardianChildSelect');
  if (childSelect) {
    childSelect.addEventListener('change', (e) => {
      state.selectedPatientId = Number(e.target.value);
      renderApp();
    });
  }

  const subSearch = $('#subpageSearchInput');
  if (subSearch) {
    subSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        window.pedicare.applySubpageSearch();
      }
    });
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = ($('#email')?.value || '').trim().toLowerCase();
  const password = $('#password')?.value || '';
  const selectedRole = $('#role')?.value || 'guardian';
  const btn = $('#loginSubmitBtn');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Signing in...';
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const profile = await fetchCurrentUserProfile(data.user.id);
    if (!profile.is_active) {
      await supabase.auth.signOut();
      throw new Error('This account has been deactivated by the clinic administrator.');
    }

    state.session = data.session;
    state.profile = profile;
    state.role = profile.role;
    state.page = 'dashboard';
    state.selectedPatientId = null;
    state.notifOpen = false;
    state.sidebarOpen = false;

    await loadDashboardData();
    renderApp();

    if (selectedRole !== profile.role) {
      toast(
        `Signed in as ${profile.full_name}. Redirected to your authorized ${profile.role.toUpperCase()} portal.`
      );
    } else {
      toast(`Welcome back, ${profile.full_name}!`);
    }
  } catch (err) {
    toast(err?.message || 'Sign in failed. Check your email and password.', true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sign In →';
    }
  }
}

function registerGlobalActions() {
  window.pedicare.navigate = (pageSlug) => {
    state.page = pageSlug;
    state.searchQuery = '';
    state.currentPage = 1;
    state.notifOpen = false;
    state.sidebarOpen = false;
    renderApp();
  };

  window.pedicare.toggleTheme = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('pedicare_theme', state.theme);
    } catch {
      // ignore storage errors
    }
    renderApp();
  };

  window.pedicare.toggleSidebar = (force) => {
    state.sidebarOpen = typeof force === 'boolean' ? force : !state.sidebarOpen;
    renderApp();
  };

  window.pedicare.toggleNotif = (force) => {
    state.notifOpen = typeof force === 'boolean' ? force : !state.notifOpen;
    renderApp();
  };

  window.pedicare.toggleLoginPassword = () => {
    const input = $('#password');
    const btn = document.querySelector('.pw-toggle');
    if (!input) return;
    const isPw = input.type === 'password';
    input.type = isPw ? 'text' : 'password';
    if (btn) btn.textContent = isPw ? 'Hide' : 'Show';
  };

  window.pedicare.refreshLiveData = async () => {
    if (state.refreshing) return;
    state.refreshing = true;
    renderApp();
    try {
      await loadDashboardData();
      toast('Synced latest records from Supabase.');
    } catch (err) {
      toast(err?.message || 'Refresh failed.', true);
    } finally {
      state.refreshing = false;
      renderApp();
    }
  };

  window.pedicare.printSummary = () => {
    window.print();
  };

  window.pedicare.applySubpageSearch = () => {
    const q = ($('#subpageSearchInput')?.value || '').trim();
    state.searchQuery = q;
    state.currentPage = 1;
    renderApp();
  };

  window.pedicare.fillDemoAccount = (idx) => {
    const acc = DEMO_ACCOUNTS[idx];
    if (!acc) return;
    if ($('#email')) $('#email').value = acc.email;
    if ($('#password')) $('#password').value = acc.password;
    if ($('#role')) $('#role').value = acc.role;
    toast(`Filled demo credentials for ${acc.label}`);
  };

  window.pedicare.logout = async () => {
    await supabase.auth.signOut();
    state.session = null;
    state.profile = null;
    state.role = 'login';
    state.page = 'dashboard';
    state.selectedPatientId = null;
    state.notifOpen = false;
    state.sidebarOpen = false;
    renderApp();
    toast('Signed out securely.');
  };

  window.pedicare.openRegisterGuardianModal = () => {
    showFormModal({
      title: 'Create Patient Account',
      description: 'Create an account to access your child’s health information. Public registration creates a verified Guardian/Patient account.',
      fields: [
        { name: 'full_name', label: 'Parent / Guardian Full Name', placeholder: 'e.g. Amanda Miller' },
        { name: 'email', label: 'Email Address', type: 'email', placeholder: 'amanda.miller@email.com' },
        { name: 'password', label: 'Password (min 6 characters)', type: 'password', placeholder: 'Create a strong password' },
        { name: 'phone', label: 'Phone Number', value: '(555) 234-5678' },
        { name: 'patient_name', label: 'Child / Patient Full Name', placeholder: 'e.g. Sophia Miller' },
        { name: 'patient_dob', label: 'Patient Date of Birth', type: 'date', value: '2020-06-15' },
        {
          name: 'patient_gender',
          label: 'Child Gender',
          type: 'select',
          value: 'Female',
          options: [
            { value: 'Female', label: 'Female' },
            { value: 'Male', label: 'Male' },
            { value: 'Other', label: 'Other' },
          ],
        },
        { name: 'blood_group', label: 'Child Blood Group', value: 'O+' },
        { name: 'allergies', label: 'Known Allergies', value: 'None reported' },
        { name: 'insurance_provider', label: 'Insurance Provider', value: 'BlueCare Health' },
      ],
      submitLabel: 'Create Account & Sign In',
      onSubmit: async (values) => {
        await callClinicEdgeFunction({
          action: 'register_guardian',
          ...values,
        });

        const { data, error } = await supabase.auth.signInWithPassword({
          email: values.email.trim().toLowerCase(),
          password: values.password,
        });
        if (error) throw error;

        state.session = data.session;
        state.profile = await fetchCurrentUserProfile(data.user.id);
        state.role = state.profile.role;
        state.page = 'dashboard';
        await loadDashboardData();
        renderApp();
        toast(`Welcome to PediCare Office, ${state.profile.full_name}!`);
      },
    });
  };

  window.pedicare.openForgotPasswordModal = () => {
    showFormModal({
      title: 'Reset Password',
      description: 'Enter your account email to receive password reset instructions from Supabase Auth.',
      fields: [
        { name: 'email', label: 'Email Address', type: 'email', placeholder: 'Enter your registered email' },
      ],
      submitLabel: 'Send Reset Link',
      onSubmit: async (values) => {
        const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        toast(`Password reset instructions sent to ${values.email}.`);
      },
    });
  };

  window.pedicare.openChangePasswordModal = () => {
    showFormModal({
      title: 'Update Account Password',
      description: 'Enter a new password for your signed-in PediCare Office account.',
      fields: [
        { name: 'new_password', label: 'New Password (min 6 characters)', type: 'password', placeholder: 'Enter new password' },
      ],
      submitLabel: 'Update Password',
      onSubmit: async (values) => {
        if (!values.new_password || values.new_password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const { error } = await supabase.auth.updateUser({ password: values.new_password });
        if (error) throw error;
        toast('Your password has been updated.');
      },
    });
  };

  registerPatientPortalActions(renderApp);
  registerDoctorActions(renderApp);
  registerNurseActions(renderApp);
  registerAdminActions(renderApp);
}

async function initApp() {
  applyTheme();
  registerGlobalActions();
  renderApp();

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.user) {
    try {
      const profile = await fetchCurrentUserProfile(session.user.id);
      if (profile && profile.is_active) {
        state.session = session;
        state.profile = profile;
        state.role = profile.role;
        await loadDashboardData();
        renderApp();
      } else {
        await supabase.auth.signOut();
      }
    } catch {
      // Fallback to login screen
    }
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && session) {
      window.pedicare.openChangePasswordModal();
    } else if (event === 'SIGNED_OUT') {
      state.session = null;
      state.profile = null;
      state.role = 'login';
      renderApp();
    }
  });
}

initApp();
