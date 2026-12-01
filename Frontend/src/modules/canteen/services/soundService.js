/**
 * Audio Notification Service using HTML5 Web Audio API
 * Synthesizes crisp procedural chime/bell sounds without requiring external MP3/WAV assets.
 */

class SoundService {
  constructor() {
    this.audioCtx = null;
    this.soundEnabled = localStorage.getItem('cms_sound_enabled') !== 'false';
  }

  getAudioContext() {
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  isSoundEnabled() {
    return this.soundEnabled;
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
    localStorage.setItem('cms_sound_enabled', this.soundEnabled ? 'true' : 'false');
  }

  toggleSound() {
    this.setSoundEnabled(!this.soundEnabled);
    if (this.soundEnabled) {
      this.playSuccessSound();
    }
    return this.soundEnabled;
  }

  /**
   * Play Kitchen Double Ding (for incoming orders)
   * Two crisp metallic bell tones
   */
  playNewOrderSound() {
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;

      // Note 1: 987 Hz (B5)
      this.createBellTone(ctx, 987.77, now, 0.4, 0.25);
      // Note 2: 1318.51 Hz (E6)
      this.createBellTone(ctx, 1318.51, now + 0.15, 0.5, 0.3);
    } catch (e) {
      console.warn('Web Audio playback error:', e);
    }
  }

  /**
   * Play Ready Token Chime (for customer order ready)
   * Ascending 3-chord pleasant hotel service chime (C5 -> E5 -> G5)
   */
  playTokenReadySound() {
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      this.createBellTone(ctx, 523.25, now, 0.45, 0.2); // C5
      this.createBellTone(ctx, 659.25, now + 0.14, 0.45, 0.22); // E5
      this.createBellTone(ctx, 783.99, now + 0.28, 0.7, 0.25); // G5
    } catch (e) {
      console.warn('Web Audio playback error:', e);
    }
  }

  /**
   * Play Warning Alert (low stock, grievance, cancelled order)
   */
  playAlertSound() {
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.24);

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.36);
    } catch (e) {
      console.warn('Web Audio playback error:', e);
    }
  }

  /**
   * Play Success Pop (collected order, marked read)
   */
  playSuccessSound() {
    if (!this.soundEnabled) return;
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      this.createBellTone(ctx, 880, now, 0.2, 0.15);
    } catch (e) {
      console.warn('Web Audio playback error:', e);
    }
  }

  /**
   * Helper to synthesize a resonant bell tone with natural envelope decay
   */
  createBellTone(ctx, freq, startTime, duration = 0.5, maxVolume = 0.2) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(maxVolume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }
}

export const soundService = new SoundService();
export default soundService;
