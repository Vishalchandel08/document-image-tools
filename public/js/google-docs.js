(function () {
  let activeDocId = null;

  async function loadDocsList() {
    const list = document.getElementById('docsList');
    list.innerHTML = '<li class="muted">Loading your Google Docs...</li>';
    try {
      const res = await fetch('/api/docs');
      const data = await res.json();
      if (!res.ok) {
        list.innerHTML = `<li class="muted">${data.error || 'Could not load documents.'}</li>`;
        return;
      }
      list.innerHTML = '';
      if (!data.files || data.files.length === 0) {
        list.innerHTML = '<li class="muted">No Google Docs found in your Drive.</li>';
        return;
      }
      data.files.forEach((doc) => {
        const li = document.createElement('li');
        li.className = `doc-item${doc.id === activeDocId ? ' active' : ''}`;
        const name = document.createElement('span');
        name.textContent = doc.name;
        const date = document.createElement('span');
        date.className = 'muted';
        date.textContent = doc.modifiedTime ? new Date(doc.modifiedTime).toLocaleDateString() : '';
        li.append(name, date);
        li.addEventListener('click', () => openDoc(doc.id, doc.name));
        list.appendChild(li);
      });
    } catch {
      list.innerHTML = '<li class="muted">Network error while loading Google Docs.</li>';
    }
  }

  async function openDoc(docId, fallbackTitle) {
    const titleEl = document.getElementById('activeDocTitle');
    const editor = document.getElementById('docEditor');
    const saveBtn = document.getElementById('docSaveBtn');
    const pdfBtn = document.getElementById('docExportPdfBtn');
    const docxBtn = document.getElementById('docExportDocxBtn');
    const resultBox = document.getElementById('docsResult');

    resultBox.classList.add('hidden');
    titleEl.textContent = fallbackTitle || 'Loading...';
    editor.disabled = true;

    try {
      const res = await fetch(`/api/docs/${encodeURIComponent(docId)}`);
      const data = await res.json();
      if (!res.ok) {
        window.AppUtils.showToast(data.error || 'Failed to open document.', 'error');
        return;
      }
      activeDocId = data.doc.documentId;
      titleEl.textContent = data.doc.title;
      editor.value = data.doc.text || '';
      editor.disabled = false;
      saveBtn.disabled = false;
      pdfBtn.disabled = false;
      docxBtn.disabled = false;
      loadDocsList();
    } catch {
      window.AppUtils.showToast('Network error while loading document.', 'error');
    }
  }

  async function exportActiveDoc(format) {
    if (!activeDocId) return;
    const resultBox = document.getElementById('docsResult');
    try {
      const res = await fetch(`/api/docs/${encodeURIComponent(activeDocId)}/export?format=${format}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        window.AppUtils.showToast(data.error || 'Export failed.', 'error');
        return;
      }
      resultBox.innerHTML = '';
      const span = document.createElement('span');
      span.textContent = `${data.downloadName} — ${window.AppUtils.formatBytes(data.outputSize)}`;
      const link = document.createElement('a');
      link.href = data.downloadUrl;
      link.className = 'btn btn-primary btn-sm';
      link.textContent = 'Download';
      resultBox.append(span, link);
      resultBox.classList.remove('hidden');
      window.AppUtils.showToast(`Exported as ${format.toUpperCase()}.`, 'success');
    } catch {
      window.AppUtils.showToast('Network error during export.', 'error');
    }
  }

  function syncDocsAuthView(state) {
    const banner = document.getElementById('docsAuthBanner');
    const workspace = document.getElementById('docsWorkspace');
    const message = document.getElementById('docsAuthMessage');
    const signInBtn = document.getElementById('docsSignInBtn');

    if (state.authenticated) {
      banner.classList.add('hidden');
      workspace.classList.remove('hidden');
      loadDocsList();
    } else {
      banner.classList.remove('hidden');
      workspace.classList.add('hidden');
      if (!state.googleConfigured) {
        message.textContent =
          'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to your .env file to enable Google Docs integration.';
        signInBtn.classList.add('hidden');
      } else {
        message.textContent = 'Sign in with Google to browse, edit, and export your Google Docs.';
        signInBtn.classList.remove('hidden');
      }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('app:auth-updated', (e) => syncDocsAuthView(e.detail));

    document.getElementById('docsRefreshBtn').addEventListener('click', loadDocsList);

    document.getElementById('docSaveBtn').addEventListener('click', async () => {
      if (!activeDocId) return;
      const saveBtn = document.getElementById('docSaveBtn');
      const editor = document.getElementById('docEditor');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        const res = await fetch(`/api/docs/${encodeURIComponent(activeDocId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: editor.value }),
        });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'Failed to save changes.', 'error');
          return;
        }
        window.AppUtils.showToast('Changes saved to Google Docs.', 'success');
      } catch {
        window.AppUtils.showToast('Network error while saving document.', 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
      }
    });

    document.getElementById('docExportPdfBtn').addEventListener('click', () => exportActiveDoc('pdf'));
    document.getElementById('docExportDocxBtn').addEventListener('click', () => exportActiveDoc('docx'));

    document.getElementById('docxImportForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('docxImportInput');
      if (!input.files || !input.files[0]) return;
      const formData = new FormData();
      formData.append('file', input.files[0]);

      try {
        const res = await fetch('/api/docs/import-docx', { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'DOCX import failed.', 'error');
          return;
        }
        input.value = '';
        window.AppUtils.showToast(`Imported "${data.doc.title}" into Google Docs.`, 'success');
        openDoc(data.doc.documentId, data.doc.title);
      } catch {
        window.AppUtils.showToast('Network error while importing DOCX.', 'error');
      }
    });

    document.getElementById('localDocxForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('localDocxTitle').value.trim();
      const text = document.getElementById('localDocxText').value;
      const resultBox = document.getElementById('localDocxResult');

      try {
        const res = await fetch('/api/docs/generate-docx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, text }),
        });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'Failed to generate DOCX.', 'error');
          return;
        }
        resultBox.innerHTML = '';
        const span = document.createElement('span');
        span.textContent = `${data.downloadName} — ${window.AppUtils.formatBytes(data.outputSize)}`;
        const link = document.createElement('a');
        link.href = data.downloadUrl;
        link.className = 'btn btn-primary btn-sm';
        link.textContent = 'Download DOCX';
        resultBox.append(span, link);
        resultBox.classList.remove('hidden');
        window.AppUtils.showToast('DOCX generated.', 'success');
      } catch {
        window.AppUtils.showToast('Network error while generating DOCX.', 'error');
      }
    });

    const localPdfBtn = document.getElementById('localPdfBtn');
    if (localPdfBtn) {
      localPdfBtn.addEventListener('click', async () => {
        const title = document.getElementById('localDocxTitle').value.trim() || 'edited-document';
        const text = document.getElementById('localDocxText').value;
        const resultBox = document.getElementById('localDocxResult');

        localPdfBtn.disabled = true;
        localPdfBtn.textContent = 'Generating...';
        try {
          const res = await fetch('/api/pdf/from-text', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, text }),
          });
          const data = await res.json();
          if (!res.ok) {
            window.AppUtils.showToast(data.error || 'Failed to generate PDF.', 'error');
            return;
          }
          resultBox.innerHTML = '';
          const span = document.createElement('span');
          span.textContent = `${data.downloadName} — ${window.AppUtils.formatBytes(data.outputSize)} • ${data.pageCount} page(s)`;
          const link = document.createElement('a');
          link.href = data.downloadUrl;
          link.className = 'btn btn-primary btn-sm';
          link.textContent = 'Download PDF';
          resultBox.append(span, link);
          resultBox.classList.remove('hidden');
          window.AppUtils.showToast('PDF generated from edited text.', 'success');
        } catch {
          window.AppUtils.showToast('Network error while generating PDF.', 'error');
        } finally {
          localPdfBtn.disabled = false;
          localPdfBtn.textContent = 'Download PDF';
        }
      });
    }
  });
})();
