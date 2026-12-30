(function () {
  const TOOL_CONFIG = {
    merge: {
      title: 'Merge PDFs',
      desc: 'Upload 2 or more PDF files to combine them into a single PDF.',
      multiple: true,
      fileLabel: 'PDF Files (2 or more)',
      fields: [],
    },
    split: {
      title: 'Split PDF',
      desc: 'Split a PDF into separate single-page PDFs (bundled as a ZIP if >1 page).',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'pages', label: 'Optional Pages (e.g., 1,3-5)', type: 'text', placeholder: 'All pages' },
      ],
    },
    extract: {
      title: 'Extract Pages',
      desc: 'Create a new PDF containing only the selected pages.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'pages', label: 'Pages to Extract (e.g., 1,3-5)', type: 'text', placeholder: '1,3-5', required: true },
      ],
    },
    'delete-pages': {
      title: 'Delete PDF Pages',
      desc: 'Remove specified pages and keep the rest.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'pages', label: 'Pages to Delete (e.g., 2,4)', type: 'text', placeholder: '2,4', required: true },
      ],
    },
    rotate: {
      title: 'Rotate PDF Pages',
      desc: 'Rotate all or selected pages clockwise.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        {
          name: 'angle',
          label: 'Rotation Angle',
          type: 'select',
          options: [
            { value: '90', text: '90° Clockwise' },
            { value: '180', text: '180°' },
            { value: '270', text: '270° (90° Counter-clockwise)' },
          ],
        },
        { name: 'pages', label: 'Optional Pages (blank = all)', type: 'text', placeholder: 'All pages' },
      ],
    },
    rearrange: {
      title: 'Rearrange PDF Pages',
      desc: 'Enter the exact new page order separated by commas.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'order', label: 'New Page Order (e.g., 3,1,2)', type: 'text', placeholder: '3,1,2', required: true },
      ],
    },
    'add-text': {
      title: 'Add / Replace Text on PDF',
      desc: 'Click the preview to place text. Enable "Cover existing text" to cleanly replace text on a premade PDF.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'text', label: 'Text Content', type: 'text', placeholder: 'Type text to see live preview...', required: true },
        { name: 'pageNumber', label: 'Page Number', type: 'number', value: '1' },
        { name: 'x', label: 'X Position (pt)', type: 'number', value: '48' },
        { name: 'y', label: 'Y Position (pt)', type: 'number', value: '700' },
        { name: 'fontSize', label: 'Font Size', type: 'number', value: '18' },
        { name: 'color', label: 'Text Color', type: 'color', value: '#111827' },
        { name: 'coverBackground', label: 'Cover existing text (whiteout box)', type: 'checkbox', checked: false },
        { name: 'bgColor', label: 'Box Color', type: 'color', value: '#ffffff' },
      ],
    },
    'add-image': {
      title: 'Add Image to PDF',
      desc: 'Embed a PNG, JPG, or WebP image. Click the preview to position it live.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'image', label: 'Image File to Insert', type: 'file', accept: '.png,.jpg,.jpeg,.webp', required: true },
        { name: 'pageNumber', label: 'Page Number', type: 'number', value: '1' },
        { name: 'x', label: 'X Position (pt)', type: 'number', value: '48' },
        { name: 'y', label: 'Y Position (pt)', type: 'number', value: '550' },
        { name: 'width', label: 'Image Width (pt)', type: 'number', value: '180' },
      ],
    },
    compress: {
      title: 'Compress PDF',
      desc: 'Rebuild the PDF using object streams and strip redundant metadata.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [],
    },
  };

  let activeTool = 'merge';
  let previewDoc = null;
  let previewPageNum = 1;
  let currentViewport = null;
  let currentPageHeightPt = 792;
  let originalFile = null;
  let workingFile = null;
  let editCount = 0;
  let overlayImgUrl = null;

  function setupPdfJsWorker() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }

  function getField(name) {
    return document.querySelector(`#pdfExtraFields [name="${name}"]`);
  }

  function updateWorkingBanner() {
    const banner = document.getElementById('pdfWorkingBanner');
    const text = document.getElementById('pdfWorkingText');
    const pdfInput = document.getElementById('pdfInput');
    if (workingFile && editCount > 0 && activeTool !== 'merge') {
      banner.classList.remove('hidden');
      text.textContent = `Editing latest result (${editCount} change${editCount === 1 ? '' : 's'} applied): ${workingFile.name}`;
      pdfInput.required = false;
    } else {
      banner.classList.add('hidden');
      pdfInput.required = !workingFile || activeTool === 'merge';
    }
  }

  function updateLiveOverlay() {
    const overlay = document.getElementById('pdfOverlay');
    const canvasWrap = document.getElementById('pdfCanvasWrap');
    const hint = document.getElementById('pdfPreviewHint');
    if (!overlay || !canvasWrap || !hint) return;

    overlay.innerHTML = '';

    const isPlaceTool = activeTool === 'add-text' || activeTool === 'add-image';
    canvasWrap.classList.toggle('place-mode', isPlaceTool && Boolean(previewDoc));
    hint.classList.toggle('hidden', !(isPlaceTool && Boolean(previewDoc)));

    if (!previewDoc || !currentViewport) return;

    const canvas = document.getElementById('pdfCanvas');
    const scale = currentViewport.scale || 1;
    // Account for CSS responsive scaling of canvas inside its container
    const cssScaleX = canvas.width > 0 ? (canvas.clientWidth || canvas.width) / canvas.width : 1;
    const cssScaleY = canvas.height > 0 ? (canvas.clientHeight || canvas.height) / canvas.height : 1;
    const pxPerPtX = scale * cssScaleX;
    const pxPerPtY = scale * cssScaleY;

    const pageInput = getField('pageNumber');
    const targetPage = pageInput ? Number(pageInput.value) || 1 : 1;
    if (targetPage !== previewPageNum) return;

    if (activeTool === 'add-text') {
      const textVal = (getField('text')?.value || '').trim();
      if (!textVal) return;

      const xPt = Number(getField('x')?.value);
      const yPt = Number(getField('y')?.value);
      const fontSizePt = Math.min(120, Math.max(6, Number(getField('fontSize')?.value) || 18));
      const color = getField('color')?.value || '#111827';
      const cover = Boolean(getField('coverBackground')?.checked);
      const bgColor = getField('bgColor')?.value || '#ffffff';

      const posX = Number.isFinite(xPt) ? xPt : 48;
      const posY = Number.isFinite(yPt) ? yPt : currentPageHeightPt - 72;

      const el = document.createElement('div');
      el.className = 'overlay-preview-text';
      el.textContent = textVal;
      el.style.left = `${posX * pxPerPtX}px`;
      el.style.top = `${(currentPageHeightPt - posY) * pxPerPtY}px`;
      el.style.fontSize = `${fontSizePt * pxPerPtY}px`;
      el.style.color = color;
      if (cover) {
        el.style.backgroundColor = bgColor;
        el.style.padding = `${4 * pxPerPtY}px ${4 * pxPerPtX}px`;
      }
      overlay.appendChild(el);
    } else if (activeTool === 'add-image' && overlayImgUrl) {
      const xPt = Number(getField('x')?.value);
      const yPt = Number(getField('y')?.value);
      const widthPt = Math.max(20, Number(getField('width')?.value) || 180);

      const posX = Number.isFinite(xPt) ? xPt : 48;
      const posY = Number.isFinite(yPt) ? yPt : 550;

      const img = document.createElement('img');
      img.className = 'overlay-preview-img';
      img.src = overlayImgUrl;
      img.alt = 'Preview image placement';
      img.style.left = `${posX * pxPerPtX}px`;
      img.style.top = `${(currentPageHeightPt - posY) * pxPerPtY}px`;
      img.style.width = `${widthPt * pxPerPtX}px`;
      overlay.appendChild(img);
    }
  }

  async function renderPreviewPage(pageNum) {
    const canvasWrap = document.getElementById('pdfCanvasWrap');
    const canvas = document.getElementById('pdfCanvas');
    const placeholder = document.getElementById('pdfPreviewPlaceholder');
    const info = document.getElementById('pdfPageInfo');
    const prevBtn = document.getElementById('pdfPrevPage');
    const nextBtn = document.getElementById('pdfNextPage');
    const extractBtn = document.getElementById('pdfExtractTextBtn');

    if (!previewDoc) {
      canvasWrap.classList.add('hidden');
      placeholder.style.display = 'block';
      info.textContent = 'No file';
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      if (extractBtn) extractBtn.disabled = true;
      currentViewport = null;
      updateLiveOverlay();
      return;
    }

    const safePage = Math.min(Math.max(1, pageNum), previewDoc.numPages);
    previewPageNum = safePage;

    const page = await previewDoc.getPage(safePage);
    const baseViewport = page.getViewport({ scale: 1 });
    currentPageHeightPt = baseViewport.height;

    const viewport = page.getViewport({ scale: 1.15 });
    currentViewport = viewport;

    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport }).promise;

    canvasWrap.classList.remove('hidden');
    placeholder.style.display = 'none';
    info.textContent = `Page ${safePage} / ${previewDoc.numPages}`;
    prevBtn.disabled = safePage <= 1;
    nextBtn.disabled = safePage >= previewDoc.numPages;
    if (extractBtn) extractBtn.disabled = false;

    updateLiveOverlay();
  }

  async function loadPdfPreviewFromBuffer(arrayBuffer, preferredPage = 1) {
    if (!window.pdfjsLib) return;
    try {
      // Clone buffer because PDF.js may detach the ArrayBuffer passed to it
      previewDoc = await window.pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
      await renderPreviewPage(preferredPage);
    } catch {
      previewDoc = null;
      await renderPreviewPage(1);
    }
  }

  async function loadPdfPreview(file, preferredPage = 1) {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    await loadPdfPreviewFromBuffer(buffer, preferredPage);
  }

  function renderToolFields() {
    const cfg = TOOL_CONFIG[activeTool];
    document.getElementById('pdfToolTitle').textContent = cfg.title;
    document.getElementById('pdfToolDesc').textContent = cfg.desc;
    document.getElementById('pdfFileLabel').textContent = cfg.fileLabel;

    const pdfInput = document.getElementById('pdfInput');
    pdfInput.multiple = Boolean(cfg.multiple);

    const extra = document.getElementById('pdfExtraFields');
    extra.innerHTML = '';

    cfg.fields.forEach((field) => {
      const label = document.createElement('label');
      label.className = field.type === 'checkbox' ? 'field field-checkbox' : 'field';
      const span = document.createElement('span');
      span.textContent = field.label;

      let input;
      if (field.type === 'select') {
        input = document.createElement('select');
        field.options.forEach((opt) => {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.text;
          input.appendChild(option);
        });
      } else {
        input = document.createElement('input');
        input.type = field.type;
        if (field.placeholder) input.placeholder = field.placeholder;
        if (field.value !== undefined) input.value = field.value;
        if (field.accept) input.accept = field.accept;
        if (field.checked) input.checked = true;
      }

      input.name = field.name;
      if (field.required) input.required = true;

      if (field.type === 'checkbox') {
        label.append(input, span);
      } else {
        label.append(span, input);
      }

      // Live overlay listeners
      input.addEventListener('input', updateLiveOverlay);
      input.addEventListener('change', (e) => {
        if (field.name === 'image') {
          if (overlayImgUrl) URL.revokeObjectURL(overlayImgUrl);
          overlayImgUrl = e.target.files && e.target.files[0] ? URL.createObjectURL(e.target.files[0]) : null;
        }
        if (field.name === 'pageNumber' && previewDoc) {
          const p = Math.min(Math.max(1, Number(e.target.value) || 1), previewDoc.numPages);
          if (p !== previewPageNum) {
            renderPreviewPage(p);
            return;
          }
        }
        updateLiveOverlay();
      });

      extra.appendChild(label);
    });

    const pageInput = getField('pageNumber');
    if (pageInput && previewDoc) {
      pageInput.value = String(previewPageNum);
    }

    updateWorkingBanner();
    updateLiveOverlay();
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupPdfJsWorker();
    renderToolFields();

    const pills = document.querySelectorAll('.pill[data-pdf-tool]');
    const form = document.getElementById('pdfForm');
    const pdfInput = document.getElementById('pdfInput');
    const submitBtn = document.getElementById('pdfSubmitBtn');
    const clearBtn = document.getElementById('pdfClearBtn');
    const revertBtn = document.getElementById('pdfRevertBtn');
    const resultBox = document.getElementById('pdfResult');
    const canvas = document.getElementById('pdfCanvas');

    pills.forEach((pill) => {
      pill.addEventListener('click', () => {
        activeTool = pill.dataset.pdfTool;
        pills.forEach((p) => p.classList.toggle('active', p === pill));
        renderToolFields();
      });
    });

    pdfInput.addEventListener('change', () => {
      if (pdfInput.files && pdfInput.files[0]) {
        originalFile = pdfInput.files[0];
        workingFile = pdfInput.files[0];
        editCount = 0;
        loadPdfPreview(workingFile, 1);
        updateWorkingBanner();
      }
    });

    // Click directly on PDF preview to place text/image coordinates
    canvas.addEventListener('click', (e) => {
      if (!previewDoc || !currentViewport) return;
      if (activeTool !== 'add-text' && activeTool !== 'add-image') return;

      const rect = canvas.getBoundingClientRect();
      const clickXRatio = (e.clientX - rect.left) / rect.width;
      const clickYRatio = (e.clientY - rect.top) / rect.height;

      const pdfWidthPt = currentViewport.width / currentViewport.scale;
      const pdfHeightPt = currentViewport.height / currentViewport.scale;

      const xPt = Math.round(clickXRatio * pdfWidthPt);
      const yPt = Math.round((1 - clickYRatio) * pdfHeightPt);

      const pageInput = getField('pageNumber');
      const xInput = getField('x');
      const yInput = getField('y');
      if (pageInput) pageInput.value = String(previewPageNum);
      if (xInput) xInput.value = String(xPt);
      if (yInput) yInput.value = String(yPt);

      updateLiveOverlay();
    });

    window.addEventListener('resize', updateLiveOverlay);

    document.getElementById('pdfPrevPage').addEventListener('click', () => {
      if (previewDoc && previewPageNum > 1) {
        renderPreviewPage(previewPageNum - 1);
        const pageInput = getField('pageNumber');
        if (pageInput) pageInput.value = String(previewPageNum);
      }
    });

    document.getElementById('pdfNextPage').addEventListener('click', () => {
      if (previewDoc && previewPageNum < previewDoc.numPages) {
        renderPreviewPage(previewPageNum + 1);
        const pageInput = getField('pageNumber');
        if (pageInput) pageInput.value = String(previewPageNum);
      }
    });

    document.getElementById('pdfExtractTextBtn').addEventListener('click', async () => {
      if (!previewDoc) return;
      const btn = document.getElementById('pdfExtractTextBtn');
      btn.disabled = true;
      btn.textContent = 'Extracting...';

      try {
        const pageTexts = [];
        for (let p = 1; p <= previewDoc.numPages; p += 1) {
          const page = await previewDoc.getPage(p);
          const content = await page.getTextContent();
          const lines = [];
          let currentLine = '';
          let lastY = null;

          for (const item of content.items) {
            if (!('str' in item)) continue;
            const y = item.transform ? item.transform[5] : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
              if (currentLine.trim()) lines.push(currentLine.trim());
              currentLine = item.str;
            } else {
              currentLine += (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
            }
            if (y !== null) lastY = y;
          }
          if (currentLine.trim()) lines.push(currentLine.trim());
          if (lines.length > 0) {
            pageTexts.push(lines.join('\n'));
          }
        }

        const extracted = pageTexts.join('\n\n--- Page Break ---\n\n');
        const baseName = (workingFile?.name || originalFile?.name || 'extracted-document').replace(/\.pdf$/i, '');

        // Switch to Google Docs / Document Editor tab and populate fields
        const docsTab = document.querySelector('.nav-tab[data-tab="docs"]');
        if (docsTab) docsTab.click();

        const titleInput = document.getElementById('localDocxTitle');
        const textArea = document.getElementById('localDocxText');
        if (titleInput) titleInput.value = `${baseName}-edited`;
        if (textArea) {
          textArea.value = extracted;
          textArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
          textArea.focus();
        }

        window.AppUtils.showToast(
          extracted.trim()
            ? `Extracted text from ${previewDoc.numPages} page(s) into the Document Editor.`
            : 'No selectable text found (this PDF may be scanned images).',
          extracted.trim() ? 'success' : 'error'
        );
      } catch {
        window.AppUtils.showToast('Failed to extract text from PDF.', 'error');
      } finally {
        btn.disabled = !previewDoc;
        btn.textContent = 'Extract Text to Editor';
      }
    });

    revertBtn.addEventListener('click', () => {
      if (!originalFile) return;
      workingFile = originalFile;
      editCount = 0;
      loadPdfPreview(workingFile, 1);
      updateWorkingBanner();
      resultBox.classList.add('hidden');
      window.AppUtils.showToast('Reverted to original PDF.', 'success');
    });

    clearBtn.addEventListener('click', () => {
      form.reset();
      originalFile = null;
      workingFile = null;
      editCount = 0;
      if (overlayImgUrl) {
        URL.revokeObjectURL(overlayImgUrl);
        overlayImgUrl = null;
      }
      previewDoc = null;
      renderPreviewPage(1);
      updateWorkingBanner();
      resultBox.classList.add('hidden');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const hasInputFiles = pdfInput.files && pdfInput.files.length > 0;
      if (activeTool === 'merge' && (!hasInputFiles || pdfInput.files.length < 2)) {
        window.AppUtils.showToast('Please select at least 2 PDF files to merge.', 'error');
        return;
      }
      const sourcePdf = activeTool === 'merge' ? null : (workingFile || (hasInputFiles ? pdfInput.files[0] : null));
      if (activeTool !== 'merge' && !sourcePdf) {
        window.AppUtils.showToast('Please select a PDF file first.', 'error');
        return;
      }

      const formData = new FormData();
      if (activeTool === 'merge') {
        Array.from(pdfInput.files).forEach((f) => formData.append('files', f));
      } else if (activeTool === 'add-image') {
        formData.append('pdf', sourcePdf);
      } else {
        formData.append('file', sourcePdf);
      }

      const extraInputs = document.querySelectorAll('#pdfExtraFields input, #pdfExtraFields select');
      extraInputs.forEach((el) => {
        if (el.type === 'file') {
          if (el.files && el.files[0]) formData.append(el.name, el.files[0]);
        } else if (el.type === 'checkbox') {
          if (el.checked) formData.append(el.name, 'true');
        } else if (el.value !== '') {
          formData.append(el.name, el.value);
        }
      });

      submitBtn.disabled = true;
      submitBtn.textContent = 'Applying...';

      try {
        const res = await fetch(`/api/pdf/${activeTool}`, { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'PDF operation failed.', 'error');
          return;
        }

        // If the output is a PDF, load it right into the live preview & set as active working PDF
        if (data.previewUrl) {
          const prevRes = await fetch(data.previewUrl);
          if (prevRes.ok) {
            const pdfBytes = await prevRes.arrayBuffer();
            const newWorking = new File([pdfBytes], data.downloadName, { type: 'application/pdf' });
            if (!originalFile && hasInputFiles) originalFile = pdfInput.files[0];
            workingFile = newWorking;
            editCount += 1;
            await loadPdfPreviewFromBuffer(pdfBytes, previewPageNum);
            updateWorkingBanner();
          }
        }

        const extraInfo =
          data.savedBytes !== undefined
            ? ` (saved ${window.AppUtils.formatBytes(data.savedBytes)})`
            : data.pageCount
              ? ` • ${data.pageCount} page(s)`
              : '';

        resultBox.innerHTML = '';
        const text = document.createElement('span');
        text.textContent = `${data.downloadName} — ${window.AppUtils.formatBytes(data.outputSize)}${extraInfo}`;
        const link = document.createElement('a');
        link.href = data.downloadUrl;
        link.className = 'btn btn-primary btn-sm';
        link.textContent = 'Download PDF';
        resultBox.append(text, link);
        resultBox.classList.remove('hidden');

        window.AppUtils.showToast('Change applied — live preview updated!', 'success');
      } catch {
        window.AppUtils.showToast('Network error while processing PDF.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Apply Change';
      }
    });
  });
})();
