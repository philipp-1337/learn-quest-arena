import AnswerButton from './AnswerButton';
import { useEffect, useMemo, useState } from 'react';
import type { Question, Answer } from 'quizTypes';
import { formatTime } from '@utils/formatTime';
import OptimizedImage from '@shared/OptimizedImage';
import { getSpeechLocale, sanitizeForSpeech, useSpeechSynthesis } from '@hooks/useSpeechSynthesis';
import type { SpeechRate } from '@hooks/useSpeechSynthesis';

interface QuizQuestionProps {
  question: Question;
  shuffledAnswers: Array<Answer & { originalIndex: number }>;
  selectedAnswers: Array<Answer & { originalIndex: number }>; // Changed to array for multi-select
  isAnswerSubmitted: boolean;
  correctAnswers: Array<Answer & { originalIndex: number }>; // Changed to array for multi-select support
  currentQuestion: number;
  totalQuestions: number;
  onAnswerSelect: (answer: Answer & { originalIndex: number }) => void;
  onSubmitAnswer: (options?: { typedAnswer?: string; selfCorrect?: boolean }) => void;
  onNext: () => void;
  onHome: () => void;
  onBack?: () => void; // For Quiz Challenge mode
  elapsedTime: number;
  showResultOverride?: boolean; // For Quiz Challenge mode
  hasProgress?: boolean; // Whether the user has progress being saved
  isMultiSelect?: boolean; // Whether this question has multiple correct answers
  flashCardMode?: boolean;
  lastAnswerCorrect?: boolean;
  isReversed?: boolean;
  onToggleReversed?: () => void;
  quizId?: string;
  speechSubjectName?: string;
}

export default function QuizQuestion({
  question,
  shuffledAnswers,
  selectedAnswers,
  isAnswerSubmitted,
  correctAnswers,
  currentQuestion,
  totalQuestions,
  onAnswerSelect,
  onSubmitAnswer,
  onNext,
  onHome,
  onBack,
  elapsedTime,
  showResultOverride,
  hasProgress = false,
  isMultiSelect = false,
  flashCardMode = false,
  lastAnswerCorrect,
  isReversed = false,
  onToggleReversed,
  quizId,
  speechSubjectName,
}: QuizQuestionProps) {
  const showFeedback = showResultOverride !== undefined ? showResultOverride : isAnswerSubmitted;
  const cancelButtonText = hasProgress ? (onBack ? 'Zurück' : 'Pausieren') : 'Quiz abbrechen';
  const cancelButtonTitle = hasProgress
    ? onBack
      ? 'Zurück zur Themenübersicht - Dein Fortschritt wird automatisch gespeichert'
      : 'Quiz pausieren - Dein Fortschritt wird automatisch gespeichert'
    : 'Quiz abbrechen';
  const [flashRevealed, setFlashRevealed] = useState(false);

  const flashCorrectAnswers = useMemo(
    () => correctAnswers.filter(a => a.type === 'text').map(a => a.content),
    [correctAnswers]
  );
  const speechText = flashCorrectAnswers.join(', ');
  const sanitizedSpeechText = sanitizeForSpeech(speechText);
  const speechLocale = getSpeechLocale(speechSubjectName);
  const { isSupported: speechSupported, activeRate, speak, stop: stopSpeech } = useSpeechSynthesis(speechLocale);
  const canUseSpeech = Boolean(speechLocale && speechSupported);
  const canSpeakCurrentCard = canUseSpeech &&
    correctAnswers.length === flashCorrectAnswers.length &&
    sanitizedSpeechText.length > 0;
  const autoSpeakStorageKey = quizId ? `flashcard_auto_speak_${quizId}` : '';
  const [autoSpeak, setAutoSpeak] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(autoSpeakStorageKey) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    stopSpeech();
    setFlashRevealed(false);
  }, [question.question, currentQuestion, stopSpeech]);

  const questionContent = (
    <>
      {(question.questionType || 'text') === 'image' && question.questionImage ? (
        <div className="space-y-4">
          <OptimizedImage
            src={question.questionImage}
            alt={question.questionImageAlt || 'Frage'}
            className="w-full rounded-lg"
            width={800}
            height={600}
          />
          {question.question && (
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white force-break" lang="de">
              {question.question}
            </h2>
          )}
        </div>
      ) : (question.questionType || 'text') === 'audio' && question.questionAudio ? (
        <div className="space-y-4">
          <audio controls className="w-full">
            <source src={question.questionAudio} />
            Dein Browser unterstützt das Audio-Element nicht.
          </audio>
          {question.question && (
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white force-break" lang="de">
              {question.question}
            </h2>
          )}
        </div>
      ) : (
        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white force-break" lang="de">
          {question.question}
        </h2>
      )}
    </>
  );

  const handleToggleAutoSpeak = () => {
    const nextValue = !autoSpeak;
    if (!nextValue) stopSpeech();
    setAutoSpeak(nextValue);
    try {
      window.localStorage.setItem(autoSpeakStorageKey, String(nextValue));
    } catch {
      // Vorlesen bleibt auch ohne verfügbaren localStorage nutzbar.
    }
  };

  const handleSpeak = (rate: SpeechRate) => {
    if (activeRate === rate) {
      stopSpeech();
    } else {
      speak(speechText, rate);
    }
  };

  const handleRevealAnswer = () => {
    // Direkt im Klick-Handler sprechen, damit iOS Safari die Nutzeraktion erkennt.
    if (autoSpeak && canSpeakCurrentCard) speak(speechText, 0.95);
    setFlashRevealed(true);
  };

  const handleRevealUnknownAnswer = () => {
    // Beide Aktionen decken die Zielantwort auf und lösen Auto-Vorlesen synchron aus.
    if (autoSpeak && canSpeakCurrentCard) speak(speechText, 0.95);
    else stopSpeech();
    setFlashRevealed(true);
    onSubmitAnswer({ selfCorrect: false });
  };

  const handleNext = () => {
    stopSpeech();
    onNext();
  };

  const speechControls = (
    <div className="mt-4 flex justify-center gap-3" aria-label="Vorlese-Steuerung">
      <button
        type="button"
        onClick={() => handleSpeak(0.95)}
        className={`inline-flex h-11 min-w-11 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${
          activeRate === 0.95
            ? 'border-indigo-400 bg-indigo-100 text-indigo-700 ring-2 ring-indigo-300 dark:border-indigo-500 dark:bg-indigo-900/60 dark:text-indigo-200 dark:ring-indigo-700'
            : 'border-gray-200 bg-white/90 text-indigo-900 hover:bg-indigo-50 hover:text-indigo-700 dark:border-gray-600 dark:bg-gray-800 dark:text-indigo-100 dark:hover:bg-gray-700 dark:hover:text-white'
        }`}
        title={activeRate === 0.95 ? 'Vorlesen stoppen' : 'Vorlesen'}
        aria-label={activeRate === 0.95 ? 'Vorlesen stoppen' : 'Vorlesen'}
        aria-pressed={activeRate === 0.95}
      >
        <span aria-hidden="true">{activeRate === 0.95 ? '■' : '🔊'}</span>
      </button>
      <button
        type="button"
        onClick={() => handleSpeak(0.72)}
        className={`inline-flex h-11 min-w-11 items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${
          activeRate === 0.72
            ? 'border-indigo-400 bg-indigo-100 text-indigo-700 ring-2 ring-indigo-300 dark:border-indigo-500 dark:bg-indigo-900/60 dark:text-indigo-200 dark:ring-indigo-700'
            : 'border-gray-200 bg-white/90 text-indigo-900 hover:bg-indigo-50 hover:text-indigo-700 dark:border-gray-600 dark:bg-gray-800 dark:text-indigo-100 dark:hover:bg-gray-700 dark:hover:text-white'
        }`}
        title={activeRate === 0.72 ? 'Langsam vorlesen stoppen' : 'Langsam vorlesen'}
        aria-label={activeRate === 0.72 ? 'Langsam vorlesen stoppen' : 'Langsam vorlesen'}
        aria-pressed={activeRate === 0.72}
      >
        <span aria-hidden="true">{activeRate === 0.72 ? '■' : '🐢'}</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-8 max-w-2xl w-full">
        {/* Toggle Direction for Flashcards */}
        {flashCardMode && onToggleReversed && (
          <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
            <div className="inline-flex rounded-xl p-1 bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
              <button
                onClick={() => {
                  if (isReversed) {
                    stopSpeech();
                    onToggleReversed?.();
                  }
                }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  !isReversed
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer'
                }`}
                title="Standard-Richtung lernen (Frage → Antwort)"
                aria-label="Standard-Richtung lernen (Frage → Antwort)"
              >
                Standard
              </button>
              <button
                onClick={() => {
                  if (!isReversed) {
                    stopSpeech();
                    onToggleReversed?.();
                  }
                }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  isReversed
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer'
                }`}
                title="Umgekehrte Richtung lernen (Antwort → Frage)"
                aria-label="Umgekehrte Richtung lernen (Antwort → Frage)"
              >
                Umgekehrt
              </button>
            </div>
            {canSpeakCurrentCard && (
              <button
                type="button"
                onClick={handleToggleAutoSpeak}
                className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                  autoSpeak
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-200'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
                }`}
                title={autoSpeak ? 'Auto-Vorlesen ausschalten' : 'Auto-Vorlesen einschalten'}
                aria-label={autoSpeak ? 'Auto-Vorlesen eingeschaltet' : 'Auto-Vorlesen ausgeschaltet'}
                aria-pressed={autoSpeak}
              >
                🔊 Auto-Vorlesen <span className="font-semibold">{autoSpeak ? 'an' : 'aus'}</span>
              </button>
            )}
          </div>
        )}

        {/* Progress and Timer */}
        <div className="mb-6">
          <div className="flex justify-between text-sm text-gray-600 dark:text-gray-400 mb-2">
            <span>Frage {currentQuestion + 1} von {totalQuestions}</span>
            <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{formatTime(elapsedTime)}</span>
            <span>{Math.round(((currentQuestion + 1) / totalQuestions) * 100)}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <div 
              className="bg-indigo-600 dark:bg-indigo-500 h-2 rounded-full transition-all"
              style={{ width: `${((currentQuestion + 1) / totalQuestions) * 100}%` }}
            />
          </div>
        </div>

        {/* Question */}
        <div className="mb-8">
          {flashCardMode ? (
            <div className="space-y-4">
              <div className="relative w-full [perspective:1000px]">
                <div
                  className="relative w-full transition-transform duration-500"
                  style={{
                    transformStyle: 'preserve-3d',
                    transform: flashRevealed || isAnswerSubmitted ? 'rotateX(180deg)' : 'rotateX(0deg)',
                  }}
                >
                  <div
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 p-6 text-center flex items-center justify-center min-h-[220px]"
                    style={{ backfaceVisibility: 'hidden' }}
                  >
                    <div className="w-full">
                      {isReversed ? (
                        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white force-break" lang="de">
                          {flashCorrectAnswers.join(', ')}
                        </h2>
                      ) : (
                        questionContent
                      )}
                      {isReversed && !flashRevealed && !isAnswerSubmitted && canSpeakCurrentCard && speechControls}
                    </div>
                  </div>
                  <div
                    className="absolute inset-0 w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6 text-center flex items-center justify-center min-h-[220px]"
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateX(180deg)' }}
                  >
                    {(flashRevealed || isAnswerSubmitted) && (
                      <div className="w-full">
                        {isReversed ? (
                          questionContent
                        ) : (
                          <p className="text-lg font-semibold text-gray-900 dark:text-white">
                            {flashCorrectAnswers.join(', ')}
                          </p>
                        )}
                        {!isReversed && canSpeakCurrentCard && speechControls}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {!flashRevealed && !isAnswerSubmitted && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={handleRevealAnswer}
                    className="w-full bg-indigo-600 text-white py-4 rounded-xl font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
                    title="Richtige Antwort zeigen"
                    aria-label="Richtige Antwort zeigen"
                  >
                    Richtige Antwort zeigen
                  </button>
                  <button
                    onClick={handleRevealUnknownAnswer}
                    className="w-full bg-red-600 text-white py-4 rounded-xl font-semibold hover:bg-red-700 transition-colors cursor-pointer"
                    title="Ich weiß es nicht"
                    aria-label="Ich weiß es nicht"
                  >
                    Ich weiß es nicht
                  </button>
                </div>
              )}
            </div>
          ) : (
            questionContent
          )}
          
          {/* Multi-Select Hinweis */}
          {isMultiSelect && !isAnswerSubmitted && !flashCardMode && (
            <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded-lg">
              <p className="text-sm text-blue-800 dark:text-blue-200 font-medium">
                ⚠️ Mehrfachauswahl: Diese Frage hat mehrere richtige Antworten. Wähle alle richtigen Antworten aus.
              </p>
            </div>
          )}
        </div>

        {/* Answers */}
        {flashCardMode ? (
          <div className="mb-8">
            <div className="space-y-4">
              {flashRevealed && !isAnswerSubmitted && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => {
                      onSubmitAnswer({ selfCorrect: true });
                      setTimeout(handleNext, 0);
                    }}
                    className="w-full bg-green-600 text-white py-3 rounded-xl font-semibold hover:bg-green-700 transition-colors cursor-pointer"
                    title="Eigene Antwort war richtig"
                    aria-label="Eigene Antwort war richtig"
                  >
                    Eigene Antwort war richtig
                  </button>
                  <button
                    onClick={() => {
                      onSubmitAnswer({ selfCorrect: false });
                      setTimeout(handleNext, 0);
                    }}
                    className="w-full bg-red-600 text-white py-3 rounded-xl font-semibold hover:bg-red-700 transition-colors cursor-pointer"
                    title="Eigene Antwort war falsch"
                    aria-label="Eigene Antwort war falsch"
                  >
                    Eigene Antwort war falsch
                  </button>
                </div>
              )}

              {flashRevealed && question.explanation && (
                <details className="p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg">
                  <summary className="text-sm text-amber-900 dark:text-amber-200 font-semibold cursor-pointer">
                    Erklärung
                  </summary>
                  <p className="mt-1 text-sm text-amber-900 dark:text-amber-100 whitespace-pre-wrap">
                    {question.explanation}
                  </p>
                </details>
              )}

              {showFeedback && lastAnswerCorrect !== undefined && !flashCardMode && (
                <div
                  className={`mt-2 p-3 rounded-lg border ${
                    lastAnswerCorrect
                      ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-700'
                      : 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-700'
                  }`}
                >
                  <p
                    className={`text-sm font-medium ${
                      lastAnswerCorrect ? 'text-green-800 dark:text-green-200' : 'text-red-800 dark:text-red-200'
                    }`}
                  >
                    {lastAnswerCorrect ? '✅ Richtig!' : '❌ Leider falsch.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4 mb-8">
            {shuffledAnswers.map((answer, idx) => {
              const isSelected = selectedAnswers.some(a => a.originalIndex === answer.originalIndex);
              const isCorrect = correctAnswers.some(ca => ca.originalIndex === answer.originalIndex);

              return (
                <AnswerButton
                  key={idx}
                  answer={answer}
                  isSelected={isSelected}
                  isCorrect={isCorrect}
                  showFeedback={showFeedback}
                  onSelect={onAnswerSelect}
                  disabled={isAnswerSubmitted}
                  isMultiSelect={isMultiSelect}
                />
              );
            })}
          </div>
        )}

        {/* Feedback nach Submit bei Multi-Select */}
        {isAnswerSubmitted && isMultiSelect && !flashCardMode && (
          (() => {
            const selectedCorrectCount = selectedAnswers.filter(a => 
              correctAnswers.some(ca => ca.originalIndex === a.originalIndex)
            ).length;
            const totalCorrectCount = correctAnswers.length;
            const missedCount = totalCorrectCount - selectedCorrectCount;
            const hasWrongSelections = selectedAnswers.some(a => 
              !correctAnswers.some(ca => ca.originalIndex === a.originalIndex)
            );

            if (selectedCorrectCount === totalCorrectCount && !hasWrongSelections) {
              // Alles richtig
              return (
                <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700 rounded-lg">
                  <p className="text-sm text-green-800 dark:text-green-200 font-medium">
                    ✅ Perfekt! Du hast alle {totalCorrectCount} richtigen Antworten erkannt.
                  </p>
                </div>
              );
            } else {
              // Nicht alle richtig oder falsche dabei
              return (
                <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 rounded-lg">
                  <p className="text-sm text-red-800 dark:text-red-200 font-medium">
                    ❌ Leider falsch. {totalCorrectCount > 1 ? `Es gab ${totalCorrectCount} richtige Antworten` : 'Es gab 1 richtige Antwort'}
                    {missedCount > 0 && ` (${missedCount} ${missedCount === 1 ? 'wurde' : 'wurden'} nicht erkannt - gelb markiert)`}
                    {hasWrongSelections && ' und du hast falsche Antworten ausgewählt'}.
                  </p>
                </div>
              );
            }
          })()
        )}

        {/* Erklärung nach der Antwort */}
        {isAnswerSubmitted && question.explanation && !flashCardMode && (
          <details className="mb-4 p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg">
            <summary className="text-sm text-amber-900 dark:text-amber-200 font-semibold cursor-pointer">
              Erklärung
            </summary>
            <p className="mt-1 text-sm text-amber-900 dark:text-amber-100 whitespace-pre-wrap">
              {question.explanation}
            </p>
          </details>
        )}

        {/* Submit Answer Button - erscheint wenn Antwort gewählt aber noch nicht geprüft */}
        {(!flashCardMode && selectedAnswers.length > 0) && !isAnswerSubmitted && (
          <button
            onClick={() => onSubmitAnswer()}
            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-semibold hover:bg-indigo-700 transition-colors mb-4 cursor-pointer"
            title="Antwort prüfen"
            aria-label="Antwort prüfen"
          >
            Antwort prüfen {!flashCardMode && isMultiSelect && `(${selectedAnswers.length} ausgewählt)`}
          </button>
        )}

        {/* Next Button - erscheint nach Prüfung */}
        {isAnswerSubmitted && (
          <button
            onClick={handleNext}
            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
            title={currentQuestion < totalQuestions - 1 ? 'Nächste Frage' : 'Ergebnis anzeigen'}
            aria-label={currentQuestion < totalQuestions - 1 ? 'Nächste Frage' : 'Ergebnis anzeigen'}
          >
            {currentQuestion < totalQuestions - 1 ? 'Nächste Frage' : 'Ergebnis anzeigen'}
          </button>
        )}

        <button
          onClick={onBack || onHome}
          className="w-full mt-4 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white cursor-pointer"
          title={cancelButtonTitle}
          aria-label={cancelButtonTitle}
        >
          {cancelButtonText}
        </button>

        {onBack && (
          <button
            onClick={onHome}
            className="w-full mt-2 text-sm text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 cursor-pointer"
            title="Zum Hauptmenü"
            aria-label="Zum Hauptmenü"
          >
            Zum Hauptmenü
          </button>
        )}
      </div>
    </div>
  );
}
