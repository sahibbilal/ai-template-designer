(function () {
  const api = window.api;
  if (!api) return;

  const btnCapture = document.getElementById('btnCapture');
  const btnAnalyze = document.getElementById('btnAnalyze');
  const btnGenerate = document.getElementById('btnGenerate');
  const btnPreview = document.getElementById('btnPreview');
  const capturePreview = document.getElementById('capturePreview');
  const captureImg = document.getElementById('captureImg');
  const captureDimensions = document.getElementById('captureDimensions');
  const analysisArea = document.getElementById('analysisArea');
  const analysisText = document.getElementById('analysisText');
  const generateStatus = document.getElementById('generateStatus');
  const previewUrl = document.getElementById('previewUrl');
  const generateLiveArea = document.getElementById('generateLiveArea');
  const generateCodeText = document.getElementById('generateCodeText');
  const livePreviewFrame = document.getElementById('livePreviewFrame');
  const settingsPanel = document.getElementById('settingsPanel');
  const btnSettingsToggle = document.getElementById('btnSettingsToggle');
  const btnSettingsClose = document.getElementById('btnSettingsClose');

  let lastCaptureDataUrl = '';
  let lastAnalysis = '';
  let previewUrlValue = '';
  let isAnalyzing = false;
  let isGenerating = false;

  const JPEG_QUALITY = 0.82;

  function resizeImageForOllama(dataUrl, maxDim = 1024) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w <= maxDim && h <= maxDim) {
          resolve(dataUrl);
          return;
        }
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  api.onAnalyzeProgress((chunk) => {
    if (!isAnalyzing) return;
    if (analysisText.textContent === 'Connecting to Ollama…' || analysisText.textContent === 'Analyzing…') {
      analysisText.textContent = chunk;
    } else {
      analysisText.textContent += chunk;
    }
    analysisText.scrollTop = analysisText.scrollHeight;
  });

  let streamedHtml = '';
  let livePreviewTimer = null;

  function updateLivePreview() {
    if (!livePreviewFrame || !streamedHtml) return;
    const html = streamedHtml.trim();
    if (html.length < 50) return;
    try {
      if (html.includes('</html>')) {
        livePreviewFrame.srcdoc = html;
      } else if (html.includes('<body') || html.includes('<style')) {
        livePreviewFrame.srcdoc = html + '\n</body></html>';
      } else if (html.includes('<!DOCTYPE') || html.includes('<html')) {
        livePreviewFrame.srcdoc = html;
      }
    } catch (_) {}
  }

  api.onGenerateProgress((chunk) => {
    if (!isGenerating) return;
    streamedHtml += chunk;
    if (generateCodeText) {
      generateCodeText.textContent = streamedHtml;
      generateCodeText.scrollTop = generateCodeText.scrollHeight;
    }
    if (!livePreviewTimer) {
      livePreviewTimer = setTimeout(() => {
        livePreviewTimer = null;
        updateLivePreview();
      }, 400);
    }
  });

  function setCapture(imgDataUrl) {
    lastCaptureDataUrl = imgDataUrl || '';
    if (lastCaptureDataUrl) {
      captureDimensions.textContent = '';
      capturePreview.classList.remove('hidden');
      captureImg.src = '';
      requestAnimationFrame(() => {
        captureImg.src = lastCaptureDataUrl;
        captureImg.onload = () => {
          captureDimensions.textContent = `${captureImg.naturalWidth} × ${captureImg.naturalHeight}`;
        };
        captureImg.onerror = () => {
          captureDimensions.textContent = 'Image failed to load';
        };
      });
      btnAnalyze.disabled = false;
    } else {
      capturePreview.classList.add('hidden');
      captureImg.src = '';
      captureDimensions.textContent = '';
      btnAnalyze.disabled = true;
    }
    btnGenerate.disabled = true;
    lastAnalysis = '';
    analysisArea.classList.add('hidden');
  }

  function setStatus(message, isError = false) {
    generateStatus.textContent = message;
    generateStatus.classList.remove('hidden', 'success', 'error');
    generateStatus.classList.add(isError ? 'error' : 'success');
  }

  /** Returns true if analysis succeeded, false on error (caller can retry). */
  async function runAnalyze() {
    if (!lastCaptureDataUrl) return false;
    btnAnalyze.disabled = true;
    isAnalyzing = true;
    analysisArea.classList.remove('hidden');
    analysisArea.classList.add('is-loading');
    analysisText.textContent = 'Resizing image…';
    analysisText.classList.add('streaming');
    try {
      const config = await api.getConfig();
      const maxDim = config.maxImageDimension > 0 ? config.maxImageDimension : 1024;
      const resized = await resizeImageForOllama(lastCaptureDataUrl, maxDim);
      analysisText.textContent = 'Analyzing…';
      const result = await api.analyzeDesign(resized, config.modelFast);
      lastAnalysis = result;
      analysisText.textContent = result || '(no output)';
      analysisText.classList.remove('streaming');
      btnGenerate.disabled = false;
      return true;
    } catch (e) {
      analysisText.textContent = 'Error: ' + e.message;
      analysisText.classList.remove('streaming');
      return false;
    } finally {
      btnAnalyze.disabled = false;
      isAnalyzing = false;
      analysisArea.classList.remove('is-loading');
    }
  }

  async function runGenerate() {
    if (!lastAnalysis && !lastCaptureDataUrl) return;
    btnGenerate.disabled = true;
    isGenerating = true;
    streamedHtml = '';
    if (generateCodeText) generateCodeText.textContent = '';
    if (generateLiveArea) {
      generateLiveArea.classList.remove('hidden');
    }
    setStatus('Preparing…', false);
    try {
      const config = await api.getConfig();
      const maxDim = config.maxImageDimension > 0 ? config.maxImageDimension : 1024;
      const resized = await resizeImageForOllama(lastCaptureDataUrl, maxDim);
      setStatus('Generating HTML/CSS…', false);
      const { indexPath } = await api.generateCode(lastAnalysis, resized, '');
      if (livePreviewTimer) clearTimeout(livePreviewTimer);
      livePreviewTimer = null;
      updateLivePreview();
      setStatus('Saved: ' + indexPath, false);
      const { url } = await api.previewStart(config.outputPath);
      previewUrlValue = url;
      previewUrl.textContent = url;
      btnPreview.disabled = false;
    } catch (e) {
      setStatus('Error: ' + e.message, true);
      btnGenerate.disabled = false;
    } finally {
      btnGenerate.disabled = false;
      isGenerating = false;
    }
  }

  btnCapture.addEventListener('click', async () => {
    btnCapture.disabled = true;
    btnCapture.innerHTML = '<span class="btn-icon-left">⋯</span> Capturing…';
    try {
      const dataUrl = await api.startCapture();
      setCapture(dataUrl || '');
      btnCapture.innerHTML = '<span class="btn-icon-left">▣</span> Select screen region';
      if (dataUrl) {
        const config = await api.getConfig();
        if (config.autoGenerate) {
          const analyzed = await runAnalyze();
          if (analyzed) await runGenerate();
        }
      }
    } finally {
      btnCapture.disabled = false;
    }
  });

  btnAnalyze.addEventListener('click', runAnalyze);

  btnGenerate.addEventListener('click', runGenerate);

  btnPreview.addEventListener('click', () => {
    if (previewUrlValue) api.openExternal(previewUrlValue);
  });

  const btnOpenOutputFolder = document.getElementById('btnOpenOutputFolder');
  if (btnOpenOutputFolder) {
    btnOpenOutputFolder.addEventListener('click', () => api.openOutputFolder());
  }

  function closeSettings() {
    settingsPanel.classList.remove('open');
    btnSettingsToggle.classList.remove('active');
  }
  function openSettings() {
    settingsPanel.classList.add('open');
    btnSettingsToggle.classList.add('active');
  }
  function toggleSettings() {
    if (settingsPanel.classList.contains('open')) {
      closeSettings();
    } else {
      openSettings();
    }
  }
  btnSettingsToggle.addEventListener('click', toggleSettings);
  btnSettingsClose.addEventListener('click', closeSettings);

  const ollamaUrl = document.getElementById('ollamaUrl');
  const modelFast = document.getElementById('modelFast');
  const modelBest = document.getElementById('modelBest');
  const outputPath = document.getElementById('outputPath');
  const previewPortEl = document.getElementById('previewPort');
  const maxImageDimensionEl = document.getElementById('maxImageDimension');
  const useBestForGen = document.getElementById('useBestForGen');
  const autoGenerateEl = document.getElementById('autoGenerate');
  const themeEl = document.getElementById('theme');
  const btnSaveSettings = document.getElementById('btnSaveSettings');

  function applyTheme(theme) {
    let resolved = theme;
    if (theme === 'system') {
      resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.body.dataset.theme = resolved || 'dark';
  }

  async function loadConfig() {
    const c = await api.getConfig();
    ollamaUrl.value = c.ollamaBaseUrl;
    modelFast.value = c.modelFast;
    modelBest.value = c.modelBest;
    outputPath.value = c.outputPath;
    if (previewPortEl) previewPortEl.value = c.previewPort || 3847;
    if (maxImageDimensionEl) maxImageDimensionEl.value = String(c.maxImageDimension || 1024);
    useBestForGen.checked = c.useBestForGenerationOnly;
    if (autoGenerateEl) autoGenerateEl.checked = c.autoGenerate === true;
    if (themeEl) {
      themeEl.value = c.theme || 'dark';
      applyTheme(c.theme || 'dark');
    }
  }

  if (themeEl) {
    themeEl.addEventListener('change', () => applyTheme(themeEl.value));
  }
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (themeEl && themeEl.value === 'system') applyTheme('system');
    });
  }

  btnSaveSettings.addEventListener('click', async () => {
    await api.setConfig({
      ollamaBaseUrl: ollamaUrl.value.trim(),
      modelFast: modelFast.value.trim(),
      modelBest: modelBest.value.trim(),
      outputPath: outputPath.value.trim(),
      previewPort: previewPortEl ? parseInt(previewPortEl.value, 10) || 3847 : 3847,
      maxImageDimension: maxImageDimensionEl ? parseInt(maxImageDimensionEl.value, 10) || 1024 : 1024,
      useBestForGenerationOnly: useBestForGen.checked,
      autoGenerate: autoGenerateEl ? autoGenerateEl.checked : false,
      theme: themeEl ? themeEl.value : 'dark',
    });
    applyTheme(themeEl ? themeEl.value : 'dark');
    closeSettings();
  });

  loadConfig();
})();
