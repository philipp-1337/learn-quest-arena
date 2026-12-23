import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechLocale = 'it-IT' | 'en-GB' | 'fr-FR' | 'es-ES';
export type SpeechRate = 0.95 | 0.72;

export function getSpeechLocale(subjectName?: string): SpeechLocale | null {
  switch (subjectName?.trim().toLocaleLowerCase('de-DE')) {
    case 'italienisch':
      return 'it-IT';
    case 'englisch':
      return 'en-GB';
    case 'französisch':
      return 'fr-FR';
    case 'spanisch':
      return 'es-ES';
    default:
      return null;
  }
}

export function sanitizeForSpeech(text: string): string {
  return text
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\/\s*/g, ', ')
    .replace(/…|\.{3}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return window.speechSynthesis;
  }
  return null;
}

function normalizeVoiceLanguage(language: string): string {
  return language.toLowerCase().replace(/_/g, '-');
}

function chooseVoice(voices: SpeechSynthesisVoice[], locale: SpeechLocale): SpeechSynthesisVoice | undefined {
  const targetLocale = normalizeVoiceLanguage(locale);
  const targetLanguage = targetLocale.split('-')[0];

  return voices
    .map((voice) => {
      const voiceLocale = normalizeVoiceLanguage(voice.lang);
      const localeScore = voiceLocale === targetLocale
        ? 100
        : voiceLocale.split('-')[0] === targetLanguage
          ? 10
          : 0;

      return {
        voice,
        score: localeScore + (voice.localService ? 2 : 0) + (voice.default ? 1 : 0),
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)[0]?.voice;
}

export function useSpeechSynthesis(locale: SpeechLocale | null) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [activeRate, setActiveRate] = useState<SpeechRate | null>(null);
  const requestId = useRef(0);
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    const synthesis = getSpeechSynthesis();
    if (!locale || !synthesis) return;

    const updateVoices = () => setVoices(synthesis.getVoices());
    updateVoices();
    synthesis.addEventListener('voiceschanged', updateVoices);

    return () => {
      synthesis.removeEventListener('voiceschanged', updateVoices);
      requestId.current += 1;
      synthesis.cancel();
    };
  }, [locale]);

  const stop = useCallback(() => {
    requestId.current += 1;
    getSpeechSynthesis()?.cancel();
    setActiveRate(null);
  }, []);

  const speak = useCallback((text: string, rate: SpeechRate) => {
    const speechText = sanitizeForSpeech(text);
    const synthesis = getSpeechSynthesis();
    if (!locale || !synthesis || !speechText) return;

    synthesis.cancel();
    synthesis.resume();
    const thisRequestId = ++requestId.current;
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = locale;

    const availableVoices = [...voices, ...synthesis.getVoices()];
    const uniqueVoices = Array.from(
      new Map(availableVoices.map((voice) => [voice.voiceURI || `${voice.name}-${voice.lang}`, voice])).values(),
    );
    const voice = chooseVoice(uniqueVoices, locale);
    if (voice) utterance.voice = voice;
    // Apply the requested pace after choosing the voice because engines may
    // reset utterance settings when the voice changes.
    utterance.rate = rate;

    const clearIfCurrent = () => {
      if (requestId.current === thisRequestId) setActiveRate(null);
    };
    utterance.onend = clearIfCurrent;
    utterance.onerror = clearIfCurrent;

    setActiveRate(rate);
    try {
      synthesis.speak(utterance);
    } catch {
      clearIfCurrent();
    }
  }, [locale, voices]);

  return {
    isSupported,
    activeRate,
    speak,
    stop,
  };
}
