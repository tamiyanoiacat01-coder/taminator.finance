import { reactive } from 'vue';

const STORAGE_KEY = 'taminator_cyberpunk_mode';

function readInitialState() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export const cyberpunkTheme = reactive({
  isOn: readInitialState(),
  booting: false,
});

let bootTimer = null;
let powerDownTimer = null;

export function syncCyberpunkClass(active) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('cyberpunk-active', Boolean(active));
}

export function setCyberpunkMode(nextState) {
  const isOn = Boolean(nextState);
  cyberpunkTheme.isOn = isOn;
  try {
    localStorage.setItem(STORAGE_KEY, isOn ? 'on' : 'off');
  } catch {
    // Ignore storage access failures
  }

  if (bootTimer) {
    clearTimeout(bootTimer);
    bootTimer = null;
  }
  if (powerDownTimer) {
    clearTimeout(powerDownTimer);
    powerDownTimer = null;
  }

  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('cyberpunk-booting', 'cyberpunk-powering-down');
  }

  syncCyberpunkClass(isOn);

  if (isOn) {
    cyberpunkTheme.booting = true;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('cyberpunk-booting');
    }
    bootTimer = setTimeout(() => {
      cyberpunkTheme.booting = false;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('cyberpunk-booting');
      }
      bootTimer = null;
    }, 1050);
  } else {
    cyberpunkTheme.booting = false;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('cyberpunk-powering-down');
      powerDownTimer = setTimeout(() => {
        document.documentElement.classList.remove('cyberpunk-powering-down');
        powerDownTimer = null;
      }, 360);
    }
  }
}

export function toggleCyberpunkMode() {
  setCyberpunkMode(!cyberpunkTheme.isOn);
}

syncCyberpunkClass(cyberpunkTheme.isOn);
