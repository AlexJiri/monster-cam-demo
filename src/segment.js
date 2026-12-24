// Cuts the streamer out of the camera picture (MediaPipe selfie segmenter, runs locally like the face tracking),
// so photo scenes can sit BEHIND the streamer: the picture of the room shows everywhere except where they are.
// MC.segment.update(video, now) every frame; MC.segment.mask is a small canvas whose alpha is "this is the
// streamer" (1) or "this is the room" (0), in video coordinates (not mirrored). It starts loading on first use.
(function (MC) {
  const MP_VERSION = '0.10.14'; // same package as face.js
  const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
  const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

  const seg = {
    status: 'off', // off | loading | ready | failed
    mask: null,
    every: 33, // ms between two runs of the model (slower machines: less often)
    ranAt: 0,
    async start() {
      if (this.status !== 'off') return;
      this.status = 'loading';
      try {
        const { ImageSegmenter, FilesetResolver } = await import(MP_URL);
        const files = await FilesetResolver.forVisionTasks(WASM_URL);
        const options = (delegate) => ({
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
        });
        try { this.task = await ImageSegmenter.createFromOptions(files, options('GPU')); }
        catch (e) { this.task = await ImageSegmenter.createFromOptions(files, options('CPU')); }
        this.status = 'ready';
      } catch (e) {
        console.warn('Segmenter failed to load', e);
        this.status = 'failed';
      }
    },
    // How sure the model is that the streamer is at this point of the video (0..1, video coordinates), or null.
    at(x, y) {
      if (!this.img || x < 0 || y < 0 || x >= 1 || y >= 1) return null;
      return this.img.data[(Math.floor(y * this.img.height) * this.img.width + Math.floor(x * this.img.width)) * 4 + 3] / 255;
    },
    update(video, now) {
      if (this.status === 'off') this.start();
      if (this.status !== 'ready' || !video || video.readyState < 2 || !video.videoWidth) return;
      if (video.currentTime === this.lastTime || now - this.ranAt < this.every) return;
      this.lastTime = video.currentTime; this.ranAt = now;
      const t0 = performance.now();
      try {
        this.task.segmentForVideo(video, now, (res) => {
          const m = res.confidenceMasks && res.confidenceMasks[0];
          if (!m) return;
          const w = m.width, h = m.height, f = m.getAsFloat32Array();
          if (!this.mask) this.mask = document.createElement('canvas');
          if (this.mask.width !== w || this.mask.height !== h) { this.mask.width = w; this.mask.height = h; this.img = new ImageData(w, h); }
          const d = this.img.data;
          for (let i = 0; i < f.length; i++) {
            // A firm edge (below 0.2 = room, above 0.7 = streamer), blended with the last mask so it doesn't flicker.
            const v = f[i], a = v < 0.2 ? 0 : v > 0.7 ? 255 : ((v - 0.2) / 0.5) * 255;
            d[i * 4 + 3] = d[i * 4 + 3] * 0.35 + a * 0.65;
          }
          this.mask.getContext('2d').putImageData(this.img, 0, 0);
        });
      } catch (e) { console.warn('Segmenter', e); this.status = 'failed'; return; }
      const ms = performance.now() - t0;
      this.cost = this.cost ? this.cost * 0.9 + ms * 0.1 : ms;
      this.every = this.cost > 25 ? 80 : this.cost > 12 ? 50 : 33;
    },
  };
  MC.segment = seg;
})(window.MC = window.MC || {});
