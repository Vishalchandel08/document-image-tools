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

  function renderIcon(theme) {
    toggle.innerHTML =
      theme === 'dark'
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  }

  renderIcon(saved);

  toggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('doc_tools_theme', next);
    renderIcon(next);
  });
}

function initLandingInteractions() {
  // Collapsible Advanced options inside Image Converter
  const advToggle = document.getElementById('advancedToggle');
  const advPanel = document.getElementById('advancedOptions');
  if (advToggle && advPanel) {
    advToggle.addEventListener('click', () => {
      const isOpen = advToggle.getAttribute('aria-expanded') === 'true';
      advToggle.setAttribute('aria-expanded', String(!isOpen));
      advPanel.classList.toggle('hidden', isOpen);
    });
  }

  // Explore More Tools cards jump to matching tab
  document.querySelectorAll('[data-goto-tab]').forEach((card) => {
    card.addEventListener('click', () => {
      const tabName = card.dataset.gotoTab;
      const targetTab = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
      if (targetTab) {
        targetTab.click();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      const focusId = card.dataset.focusId;
      if (focusId) {
        setTimeout(() => {
          const el = document.getElementById(focusId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.focus();
          }
        }, 120);
      }
    });
  });

  // FAQ accordion
  document.querySelectorAll('.faq-item').forEach((item) => {
    const btn = item.querySelector('.faq-question');
    const icon = item.querySelector('.faq-icon');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const willOpen = !item.classList.contains('open');
      document.querySelectorAll('.faq-item').forEach((other) => {
        other.classList.remove('open');
        const otherBtn = other.querySelector('.faq-question');
        const otherIcon = other.querySelector('.faq-icon');
        if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
        if (otherIcon) otherIcon.textContent = '+';
      });
      if (willOpen) {
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        if (icon) icon.textContent = '\u2212';
      }
    });
  });

  // Footer info links
  document.querySelectorAll('[data-toast-info]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      showToast(link.dataset.toastInfo, 'info');
    });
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
  initLandingInteractions();
  initAuthQueryToast();

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    showToast('Signed out.', 'success');
    fetchAuthStatus();
  });

  fetchAuthStatus();
});
