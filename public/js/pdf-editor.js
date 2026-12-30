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
      desc: 'Split a PDF into separate single-page PDFs (bundled as a ZIP).',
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
      title: 'Add Text to PDF',
      desc: 'Overlay text onto a chosen PDF page.',
      multiple: false,
      fileLabel: 'PDF File',
      fields: [
        { name: 'text', label: 'Text Content', type: 'text', placeholder: 'Approved / Confidential', required: true },
        { name: 'pageNumber', label: 'Page Number', type: 'number', value: '1' },
        { name: 'x', label: 'X Position (pt)', type: 'number', value: '48' },
        { name: 'y', label: 'Y Position (pt)', type: 'number', value: '700' },
        { name: 'fontSize', label: 'Font Size', type: 'number', value: '18' },
        { name: 'color', label: 'Text Color', type: 'color', value: '#111827' },
      ],
    },
    'add-image': {
      title: 'Add Image to PDF',
      desc: 'Embed a PNG, JPG, or WebP image onto a chosen PDF page.',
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

  function setupPdfJsWorker() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }

  async function renderPreviewPage(pageNum) {
    const canvas = document.getElementById('pdfCanvas');
    const placeholder = document.getElementById('pdfPreviewPlaceholder');
    const info = document.getElementById('pdfPageInfo');
    const prevBtn = document.getElementById('pdfPrevPage');
    const nextBtn = document.getElementById('pdfNextPage');

    if (!previewDoc) {
      canvas.style.display = 'none';
      placeholder.style.display = 'block';
      info.textContent = 'No file';
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }

    const page = await previewDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.15 });
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport }).promise;

    canvas.style.display = 'block';
    placeholder.style.display = 'none';
    info.textContent = `Page ${pageNum} / ${previewDoc.numPages}`;
    prevBtn.disabled = pageNum <= 1;
    nextBtn.disabled = pageNum >= previewDoc.numPages;
  }

  async function loadPdfPreview(file) {
    if (!file || !window.pdfjsLib) return;
    try {
      const buffer = await file.arrayBuffer();
      previewDoc = await window.pdfjsLib.getDocument({ data: buffer }).promise;
      previewPageNum = 1;
      await renderPreviewPage(previewPageNum);
    } catch {
      previewDoc = null;
      await renderPreviewPage(1);
    }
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
      label.className = 'field';
      const span = document.createElement('span');
      span.textContent = field.label;
      label.appendChild(span);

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
      }

      input.name = field.name;
      if (field.required) input.required = true;
      label.appendChild(input);
      extra.appendChild(label);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupPdfJsWorker();
    renderToolFields();

    const pills = document.querySelectorAll('.pill[data-pdf-tool]');
    const form = document.getElementById('pdfForm');
    const pdfInput = document.getElementById('pdfInput');
    const submitBtn = document.getElementById('pdfSubmitBtn');
    const clearBtn = document.getElementById('pdfClearBtn');
    const resultBox = document.getElementById('pdfResult');

    pills.forEach((pill) => {
      pill.addEventListener('click', () => {
        activeTool = pill.dataset.pdfTool;
        pills.forEach((p) => p.classList.toggle('active', p === pill));
        resultBox.classList.add('hidden');
        renderToolFields();
      });
    });

    pdfInput.addEventListener('change', () => {
      if (pdfInput.files && pdfInput.files[0]) {
        loadPdfPreview(pdfInput.files[0]);
      }
    });

    document.getElementById('pdfPrevPage').addEventListener('click', () => {
      if (previewDoc && previewPageNum > 1) {
        previewPageNum -= 1;
        renderPreviewPage(previewPageNum);
      }
    });

    document.getElementById('pdfNextPage').addEventListener('click', () => {
      if (previewDoc && previewPageNum < previewDoc.numPages) {
        previewPageNum += 1;
        renderPreviewPage(previewPageNum);
      }
    });

    clearBtn.addEventListener('click', () => {
      form.reset();
      previewDoc = null;
      renderPreviewPage(1);
      resultBox.classList.add('hidden');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pdfInput.files || pdfInput.files.length === 0) {
        window.AppUtils.showToast('Please select a PDF file first.', 'error');
        return;
      }

      const formData = new FormData();
      if (activeTool === 'merge') {
        Array.from(pdfInput.files).forEach((f) => formData.append('files', f));
      } else if (activeTool === 'add-image') {
        formData.append('pdf', pdfInput.files[0]);
      } else {
        formData.append('file', pdfInput.files[0]);
      }

      const extraInputs = document.querySelectorAll('#pdfExtraFields input, #pdfExtraFields select');
      extraInputs.forEach((el) => {
        if (el.type === 'file') {
          if (el.files && el.files[0]) formData.append(el.name, el.files[0]);
        } else if (el.value !== '') {
          formData.append(el.name, el.value);
        }
      });

      submitBtn.disabled = true;
      submitBtn.textContent = 'Processing...';
      resultBox.classList.add('hidden');

      try {
        const res = await fetch(`/api/pdf/${activeTool}`, { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'PDF operation failed.', 'error');
          return;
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
        link.textContent = 'Download';
        resultBox.append(text, link);
        resultBox.classList.remove('hidden');

        window.AppUtils.showToast('PDF processed successfully.', 'success');
      } catch {
        window.AppUtils.showToast('Network error while processing PDF.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Process PDF';
      }
    });
  });
})();
