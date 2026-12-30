window.AppState = {
  authenticated: false,
  googleConfigured: false,
  user: null,
  guestUsage: { used: 0, limit: 3, remaining: 3 },
};

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function showToast(message, type = 'info') {
  const banner = document.getElementById('toastBanner');
  if (!banner) return;
  banner.textContent = message;
  banner.className = `toast ${type}`;
  banner.classList.remove('hidden');
  clearTimeout(banner._timer);
  banner._timer = setTimeout(() => {
    banner.classList.add('hidden');
  }, 5500);
}

function syncGuestLocalStorage(used) {
  try {
    const stored = Number(localStorage.getItem('doc_tools_guest_conversions') || 0);
    const merged = Math.max(stored, Number(used || 0));
    localStorage.setItem('doc_tools_guest_conversions', String(merged));
    return merged;
  } catch {
    return Number(used || 0);
  }
}

function renderAuthUI() {
  const signInBtn = document.getElementById('signInBtn');
  const userMenu = document.getElementById('userMenu');
  const userName = document.getElementById('userName');
  const userAvatar = document.getElementById('userAvatar');
  const guestBadge = document.getElementById('guestBadge');

  if (window.AppState.authenticated && window.AppState.user) {
    signInBtn.classList.add('hidden');
    userMenu.classList.remove('hidden');
    guestBadge.classList.add('hidden');
    userName.textContent = window.AppState.user.name || window.AppState.user.email || 'Account';
    if (window.AppState.user.picture) {
      userAvatar.src = window.AppState.user.picture;
      userAvatar.classList.remove('hidden');
    } else {
      userAvatar.classList.add('hidden');
    }
  } else {
    signInBtn.classList.remove('hidden');
    userMenu.classList.add('hidden');
    guestBadge.classList.remove('hidden');
    const { remaining, limit } = window.AppState.guestUsage;
    guestBadge.textContent = `${remaining}/${limit} free`;
    if (!window.AppState.googleConfigured) {
      signInBtn.title = 'Add Google OAuth credentials in .env to enable sign-in';
    }
  }

  document.dispatchEvent(new CustomEvent('app:auth-updated', { detail: window.AppState }));
}

async function fetchAuthStatus() {
  try {
    const res = await fetch('/api/auth/status');
    if (!res.ok) return;
    const data = await res.json();
    window.AppState.authenticated = Boolean(data.authenticated);
    window.AppState.googleConfigured = Boolean(data.googleConfigured);
    window.AppState.user = data.user || null;
    if (data.guestUsage) {
      const mergedUsed = syncGuestLocalStorage(data.guestUsage.used);
      const limit = Number(data.guestUsage.limit || 3);
      window.AppState.guestUsage = {
        used: mergedUsed,
        limit,
        remaining: Math.max(0, limit - mergedUsed),
      };
    }
    renderAuthUI();
  } catch (err) {
    console.error('Failed to check auth status:', err);
  }
}

function initTabs() {
  const tabs = document.querySelectorAll('.nav-tab');
  const panels = document.querySelectorAll('.tab-panel');

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      tabs.forEach((t) => t.classList.toggle('active', t === tab));
      panels.forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
    });
  });
}

function initTheme() {
  const toggle = document.getElementById('themeToggle');
  const saved = localStorage.getItem('doc_tools_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  toggle.textContent = saved === 'dark' ? '☀️' : '🌙';

  toggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('doc_tools_theme', next);
    toggle.textContent = next === 'dark' ? '☀️' : '🌙';
  });
}

function initAuthQueryToast() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get('auth');
  if (!status) return;
  if (status === 'success') showToast('Signed in with Google.', 'success');
  if (status === 'cancelled') showToast('Google sign-in was cancelled.', 'error');
  if (status === 'error') showToast('Google sign-in failed. Please try again.', 'error');
  if (status === 'not_configured') showToast('Google OAuth is not configured in .env yet.', 'error');
  window.history.replaceState({}, document.title, window.location.pathname);
}

window.AppUtils = { formatBytes, showToast, fetchAuthStatus, renderAuthUI, syncGuestLocalStorage };

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initTabs();
  initAuthQueryToast();

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    showToast('Signed out.', 'success');
    fetchAuthStatus();
  });

  fetchAuthStatus();
});
