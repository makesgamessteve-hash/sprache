import { speechTag } from './languages'

/**
 * Everything that reads aloud goes through speak(). A speech service with the
 * learner's own key can be added here later without touching the screens.
 */
const synth = typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis
// Some browsers load their voices only after they are first asked for.
synth?.getVoices()

const normal = (tag: string) => tag.replace('_', '-').toLowerCase()

function findVoice(lang: string) {
  const tag = normal(speechTag(lang))
  const voices = synth?.getVoices() ?? []
  return (
    voices.find((v) => normal(v.lang) === tag) ??
    // Mandarin and Cantonese share "zh", so do not swap one for the other.
    (tag.startsWith('zh') ? undefined : voices.find((v) => normal(v.lang).split('-')[0] === tag.split('-')[0]))
  )
}

/** Returns false if the device has no voice for the language. */
export function speak(text: string, lang: string): boolean {
  if (!synth) return false
  const voice = findVoice(lang)
  if (!voice && synth.getVoices().length) return false
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = speechTag(lang)
  if (voice) utterance.voice = voice
  utterance.rate = 0.9
  synth.speak(utterance)
  return true
}
