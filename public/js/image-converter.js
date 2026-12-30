(function () {
  let selectedFiles = [];

  document.addEventListener('DOMContentLoaded', () => {
    const dropzone = document.getElementById('imgDropzone');
    const fileInput = document.getElementById('imgInput');
    const fileList = document.getElementById('imgFileList');
    const formatSelect = document.getElementById('imgFormat');
    const qualitySlider = document.getElementById('imgQuality');
    const qualityValue = document.getElementById('imgQualityValue');
    const widthInput = document.getElementById('imgWidth');
    const heightInput = document.getElementById('imgHeight');
    const fitSelect = document.getElementById('imgFit');
    const convertBtn = document.getElementById('imgConvertBtn');
    const clearBtn = document.getElementById('imgClearBtn');
    const resultsCard = document.getElementById('imgResults');
    const resultsList = document.getElementById('imgResultsList');

    function renderFiles() {
      fileList.innerHTML = '';
      selectedFiles.forEach((file, idx) => {
        const li = document.createElement('li');
        li.className = 'file-item';
        const info = document.createElement('span');
        info.textContent = `${file.name} (${window.AppUtils.formatBytes(file.size)})`;
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn-danger-text';
        removeBtn.textContent = 'Remove';
        removeBtn.addEventListener('click', () => {
          selectedFiles.splice(idx, 1);
          renderFiles();
        });
        li.append(info, removeBtn);
        fileList.appendChild(li);
      });
      convertBtn.disabled = selectedFiles.length === 0;
    }

    function addFiles(files) {
      const incoming = Array.from(files || []);
      for (const file of incoming) {
        if (selectedFiles.length >= 10) {
          window.AppUtils.showToast('Maximum 10 images per batch.', 'error');
          break;
        }
        selectedFiles.push(file);
      }
      renderFiles();
    }

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', (e) => {
      addFiles(e.target.files);
      fileInput.value = '';
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      addFiles(e.dataTransfer.files);
    });

    qualitySlider.addEventListener('input', () => {
      qualityValue.textContent = qualitySlider.value;
    });

    clearBtn.addEventListener('click', () => {
      selectedFiles = [];
      renderFiles();
      resultsCard.classList.add('hidden');
      resultsList.innerHTML = '';
    });

    convertBtn.addEventListener('click', async () => {
      if (selectedFiles.length === 0) return;

      const formData = new FormData();
      selectedFiles.forEach((f) => formData.append('images', f));
      formData.append('format', formatSelect.value);
      formData.append('quality', qualitySlider.value);
      if (widthInput.value) formData.append('width', widthInput.value);
      if (heightInput.value) formData.append('height', heightInput.value);
      formData.append('fit', fitSelect.value);

      convertBtn.disabled = true;
      convertBtn.textContent = 'Converting...';

      try {
        const res = await fetch('/api/images/convert', { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok) {
          window.AppUtils.showToast(data.error || 'Image conversion failed.', 'error');
          return;
        }

        resultsList.innerHTML = '';

        if (data.zip) {
          const zipRow = document.createElement('div');
          zipRow.className = 'result-item';
          const label = document.createElement('span');
          label.innerHTML = `<strong>All ${data.files.length} images (ZIP)</strong> — ${window.AppUtils.formatBytes(data.zip.outputSize)}`;
          const link = document.createElement('a');
          link.href = data.zip.downloadUrl;
          link.className = 'btn btn-primary btn-sm';
          link.textContent = 'Download ZIP';
          zipRow.append(label, link);
          resultsList.appendChild(zipRow);
        }

        data.files.forEach((file) => {
          const row = document.createElement('div');
          row.className = 'result-item';
          const label = document.createElement('span');
          const savings =
            file.originalSize > file.outputSize
              ? ` (saved ${window.AppUtils.formatBytes(file.originalSize - file.outputSize)})`
              : '';
          label.textContent = `${file.downloadName} — ${window.AppUtils.formatBytes(file.outputSize)}${savings} • ${file.width}×${file.height}`;
          const link = document.createElement('a');
          link.href = file.downloadUrl;
          link.className = 'btn btn-outline btn-sm';
          link.textContent = 'Download';
          row.append(label, link);
          resultsList.appendChild(row);
        });

        resultsCard.classList.remove('hidden');
        window.AppUtils.showToast(`Converted ${data.files.length} image(s).`, 'success');

        if (data.guestUsage) {
          const mergedUsed = window.AppUtils.syncGuestLocalStorage(data.guestUsage.used);
          window.AppState.guestUsage = {
            used: mergedUsed,
            limit: data.guestUsage.limit,
            remaining: Math.max(0, data.guestUsage.limit - mergedUsed),
          };
          window.AppUtils.renderAuthUI();
        }
      } catch (err) {
        window.AppUtils.showToast('Network error while converting images.', 'error');
      } finally {
        convertBtn.disabled = selectedFiles.length === 0;
        convertBtn.textContent = 'Convert Images';
      }
    });
  });
})();
