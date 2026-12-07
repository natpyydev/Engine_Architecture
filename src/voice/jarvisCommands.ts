import type { WhisperRequest, WhisperResponse } from '../workers/whisperWorker';
import { JARVIS_PITCH, JARVIS_RATE, isSpeechSupported, resolveJarvisVoice } from '../engine/speech';
import type { Gear } from '../engine/drivetrain';
import { CylinderMaterialId, ENGINE_PARAM_LIMITS } from '../engine/engineParams';
import { CYLINDER_MATERIALS } from '../engine/cylinderMaterials';

/* ---------------------------------------------------------------------------------------------
 * J.A.R.V.I.S.-style voice commands, hybrid:
 *   - online + browser SpeechRecognition available -> "Fast Online" (instant results)
 *   - otherwise, or on any recogniser/network error -> "Offline": microphone -> energy VAD ->
 *     Whisper tiny.en in a worker (src/workers/whisperWorker.ts), served from the browser cache.
 * ------------------------------------------------------------------------------------------- */

/** What a voice command can ask the app to do. */
export type JarvisAction =
  | { kind: 'ar'; on: boolean }
  | { kind: 'view'; view: 'exploded' | 'normal' | 'cutaway' }
  | { kind: 'shift'; dir: 1 | -1 }
  | { kind: 'gear'; gear: Gear }
  | { kind: 'rpm'; value: number }
  | { kind: 'heat'; value: number }
  | { kind: 'material'; id: CylinderMaterialId }
  | { kind: 'launch'; on: boolean }
  | { kind: 'status' }
  | { kind: 'talk'; topic: 'hello' | 'morning' | 'afternoon' | 'evening' | 'thanks' | 'who' }
  | { kind: 'lang'; lang: JarvisLang }
  | { kind: 'theme'; theme: 'dark' | 'light' | 'red' | 'moss' | 'ultra' | 'christmas' }
  | { kind: 'preset'; id: 'cold-idle' | 'peak-efficiency' | 'thermal-overheat' | 'high-conduction' }
  | { kind: 'play'; on: boolean }
  | { kind: 'timeScale'; value: number }
  | { kind: 'ui'; hidden: boolean }
  | { kind: 'tour' }
  | { kind: 'suggest' };

export interface JarvisCommand {
  action: JarvisAction;
  /** Short line J.A.R.V.I.S. says back (in the active language) */
  reply: string;
}

export const RPM_MIN = 500;
export const RPM_MAX = 7000;
export const IDLE_COMMAND_RPM = 900;
export const REV_COMMAND_RPM = 6500;
export const EXPLODE_COMMAND_AMOUNT = 0.75;
/** Launch control: the pull shifts up each time the engine climbs to this rpm. */
export const LAUNCH_SHIFT_RPM = 6750;
export const FULL_HEAT_PCT = 150;
export const LOW_HEAT_PCT = 30;

/* ------------------------------------------------------------------ languages */

export type JarvisLang = 'en' | 'fil' | 'ja' | 'es';

export const JARVIS_LANGS: Record<JarvisLang, { code: string; short: string; native: string }> = {
  en: { code: 'en-US', short: 'EN', native: 'English' },
  fil: { code: 'fil-PH', short: 'FIL', native: 'Filipino' },
  ja: { code: 'ja-JP', short: 'JA', native: '日本語' },
  es: { code: 'es-ES', short: 'ES', native: 'Español' },
};
export const JARVIS_LANG_ORDER: JarvisLang[] = ['en', 'fil', 'ja', 'es'];

const LANG_STORAGE_KEY = 'jarvis-voice-lang';

function loadLang(): JarvisLang {
  try {
    const v = window.localStorage.getItem(LANG_STORAGE_KEY);
    return v && v in JARVIS_LANGS ? (v as JarvisLang) : 'en';
  } catch {
    return 'en';
  }
}

let currentLang: JarvisLang = loadLang();

export function getJarvisLang(): JarvisLang {
  return currentLang;
}

/** Sets the language used for replies, speech and (via the listener) recognition. Only called when a command runs, never while parsing. */
export function setJarvisLang(lang: JarvisLang): void {
  currentLang = lang;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* storage blocked: the choice just will not persist */
  }
}

type TextKey =
  | 'hello' | 'morning' | 'afternoon' | 'evening' | 'thanks' | 'who' | 'statusOk' | 'statusWarn'
  | 'gear' | 'neutral' | 'gearBlocked' | 'heat' | 'material' | 'launch' | 'launchDone' | 'launchAbort' | 'launchNone'
  | 'lang' | 'rpm' | 'up' | 'down' | 'idle' | 'rev' | 'pause' | 'play' | 'arOn' | 'arOff' | 'explode' | 'assemble'
  | 'cutaway' | 'theme' | 'preset' | 'overheat' | 'tour' | 'help' | 'uiShow' | 'uiHide' | 'slow' | 'real';

const TEXT: Record<JarvisLang, Record<TextKey, string>> = {
  en: {
    hello: 'Good day. Physics Engine Lab systems are online and ready.',
    morning: 'Good morning. All Physics Engine Lab systems are online and ready.',
    afternoon: 'Good afternoon. Physics Engine Lab is online and ready.',
    evening: 'Good evening. Physics Engine Lab is online and at your service.',
    thanks: "You're most welcome, Sir. Always a pleasure.",
    who: 'I am J.A.R.V.I.S., the voice of the Physics Engine Lab, built by Group 6 of MNHS Main STEM.',
    statusOk: 'All systems nominal. Currently in {g} at {rpm} RPM, wall temperature {temp} Kelvin, thermal efficiency {eff} percent.',
    statusWarn: 'Caution, the wall is past its material limit. Currently in {g} at {rpm} RPM, wall {temp} Kelvin, efficiency {eff} percent.',
    gear: 'Gear {n} engaged.',
    neutral: 'Shifting to neutral.',
    gearBlocked: 'Shift refused. The engine would over-rev.',
    heat: 'Heat input set to {n} percent.',
    material: '{name} selected. Thermal conductivity {k} watts per metre kelvin, maximum {t} Kelvin.',
    launch: 'Engaging launch sequence. Running first through sixth gear pull.',
    launchDone: 'Sixth gear engaged. Pull complete.',
    launchAbort: 'Launch sequence aborted.',
    launchNone: 'No launch sequence is running.',
    lang: 'Switching to English.',
    rpm: 'Setting the engine to {n} rpm, Sir.',
    up: 'Shifting up.',
    down: 'Shifting down.',
    idle: 'Returning to idle.',
    rev: 'Full throttle. Brace yourself, Sir.',
    pause: 'Simulation paused.',
    play: 'Simulation running.',
    arOn: 'Mask engaged, Sir. Hand tracking online.',
    arOff: 'Standing by.',
    explode: 'Separating components, Sir.',
    assemble: 'Reassembling the engine.',
    cutaway: 'Engaging cutaway inspection view.',
    theme: '{name} engaged.',
    preset: '{name} profile loaded.',
    overheat: 'Warning: pushing cylinder walls past thermal limits.',
    tour: 'Starting the guided tour, Sir.',
    help: 'At your service, Sir.',
    uiShow: 'Interface restored.',
    uiHide: 'Presentation mode, Sir.',
    slow: 'Slow motion, Sir.',
    real: 'Back to real time.',
  },
  fil: {
    hello: 'Magandang araw. Online at handa na ang mga sistema ng Physics Engine Lab.',
    morning: 'Magandang umaga. Handa na ang lahat ng sistema ng Physics Engine Lab.',
    afternoon: 'Magandang hapon. Online at handa na ang Physics Engine Lab.',
    evening: 'Magandang gabi. Online ang Physics Engine Lab at nakahanda sa inyo.',
    thanks: 'Walang anuman, Sir. Lagi akong handang tumulong.',
    who: 'Ako si J.A.R.V.I.S., ang boses ng Physics Engine Lab, gawa ng Group 6 ng MNHS Main STEM.',
    statusOk: 'Maayos ang lahat ng sistema. Kasalukuyang nasa {g}, {rpm} RPM, temperatura ng dingding {temp} Kelvin, thermal efficiency {eff} porsyento.',
    statusWarn: 'Babala, lampas na sa limitasyon ng materyal ang dingding. Nasa {g}, {rpm} RPM, {temp} Kelvin, efficiency {eff} porsyento.',
    gear: 'Kambyo {n} na.',
    neutral: 'Inililipat sa neutral.',
    gearBlocked: 'Hindi pwede ang pagkambyo. Sobra ang ikot ng makina.',
    heat: 'Ang heat input ay {n} porsyento na.',
    material: 'Napili ang {name}. Thermal conductivity {k} watts bawat metro kelvin, pinakamataas na {t} Kelvin.',
    launch: 'Sinisimulan ang launch sequence. Una hanggang ikaanim na kambyo.',
    launchDone: 'Nasa ikaanim na kambyo na. Tapos na ang pull.',
    launchAbort: 'Itinigil ang launch sequence.',
    launchNone: 'Walang tumatakbong launch sequence.',
    lang: 'Tagalog na ang gagamitin ko, Sir.',
    rpm: 'Inilalagay ang makina sa {n} rpm, Sir.',
    up: 'Taas kambyo.',
    down: 'Baba kambyo.',
    idle: 'Bumabalik sa idle.',
    rev: 'Buong bilis. Humawak kayo, Sir.',
    pause: 'Naka-pause ang simulation.',
    play: 'Tumatakbo ang simulation.',
    arOn: 'Bukas na ang kamera, Sir. Online ang hand tracking.',
    arOff: 'Naka-standby.',
    explode: 'Pinaghihiwalay ang mga piyesa, Sir.',
    assemble: 'Binubuo muli ang makina.',
    cutaway: 'Binubuksan ang cutaway view.',
    theme: 'Aktibo na ang {name}.',
    preset: 'Naka-load na ang {name}.',
    overheat: 'Babala: lalampas na sa thermal limit ang mga dingding ng silindro.',
    tour: 'Sinisimulan ang guided tour, Sir.',
    help: 'Nakahanda po, Sir.',
    uiShow: 'Ibinalik ang interface.',
    uiHide: 'Presentation mode, Sir.',
    slow: 'Slow motion, Sir.',
    real: 'Balik sa real time.',
  },
  ja: {
    hello: 'こんにちは。フィジックス・エンジン・ラボの全システムが稼働中です。',
    morning: 'おはようございます。全システム、準備完了です。',
    afternoon: 'こんにちは。フィジックス・エンジン・ラボは準備完了です。',
    evening: 'こんばんは。フィジックス・エンジン・ラボは待機中です。',
    thanks: 'どういたしまして。いつでもお任せください。',
    who: '私はJ.A.R.V.I.S.です。MNHSメインSTEMのグループ6が開発した、フィジックス・エンジン・ラボの音声アシスタントです。',
    statusOk: '全システム正常です。現在{g}、{rpm}回転、壁面温度{temp}ケルビン、熱効率{eff}パーセントです。',
    statusWarn: '警告、壁面温度が材料の限界を超えています。現在{g}、{rpm}回転、{temp}ケルビン、効率{eff}パーセントです。',
    gear: '{n}速に入りました。',
    neutral: 'ニュートラルにします。',
    gearBlocked: 'シフトを拒否しました。オーバーレブになります。',
    heat: '熱入力を{n}パーセントに設定しました。',
    material: '{name}を選択しました。熱伝導率は{k}ワット毎メートルケルビン、最高温度は{t}ケルビンです。',
    launch: 'ローンチシーケンスを開始します。1速から6速まで全開加速です。',
    launchDone: '6速に入りました。加速完了です。',
    launchAbort: 'ローンチシーケンスを中止しました。',
    launchNone: '実行中のローンチはありません。',
    lang: '日本語に切り替えました。',
    rpm: 'エンジンを{n}回転に設定します。',
    up: 'シフトアップします。',
    down: 'シフトダウンします。',
    idle: 'アイドリングに戻します。',
    rev: '全開です。ご注意ください。',
    pause: 'シミュレーションを一時停止しました。',
    play: 'シミュレーションを再開しました。',
    arOn: 'カメラを起動しました。ハンドトラッキング、オンラインです。',
    arOff: '待機中です。',
    explode: '部品を分解します。',
    assemble: 'エンジンを組み立て直します。',
    cutaway: '断面ビューに切り替えます。',
    theme: '{name}に切り替えました。',
    preset: '{name}を読み込みました。',
    overheat: '警告：シリンダー壁が熱の限界を超えます。',
    tour: 'ガイドツアーを開始します。',
    help: 'お任せください。',
    uiShow: 'インターフェースを戻しました。',
    uiHide: 'プレゼンテーションモードです。',
    slow: 'スローモーションです。',
    real: '通常速度に戻します。',
  },
  es: {
    hello: 'Buen día. Los sistemas del Physics Engine Lab están en línea y listos.',
    morning: 'Buenos días. Todos los sistemas del Physics Engine Lab están listos.',
    afternoon: 'Buenas tardes. El Physics Engine Lab está en línea y listo.',
    evening: 'Buenas noches. El Physics Engine Lab está en línea a su servicio.',
    thanks: 'De nada, señor. Siempre es un placer.',
    who: 'Soy J.A.R.V.I.S., la voz del Physics Engine Lab, creado por el Grupo 6 de MNHS Main STEM.',
    statusOk: 'Todos los sistemas en orden. Actualmente en {g} a {rpm} RPM, temperatura de pared {temp} Kelvin, eficiencia térmica {eff} por ciento.',
    statusWarn: 'Precaución, la pared superó el límite del material. En {g} a {rpm} RPM, pared a {temp} Kelvin, eficiencia {eff} por ciento.',
    gear: 'Marcha {n} engranada.',
    neutral: 'Cambiando a punto muerto.',
    gearBlocked: 'Cambio rechazado. El motor se sobrerrevolucionaría.',
    heat: 'Aporte de calor fijado en {n} por ciento.',
    material: '{name} seleccionado. Conductividad térmica {k} vatios por metro kelvin, máximo {t} Kelvin.',
    launch: 'Iniciando secuencia de lanzamiento. De primera a sexta marcha.',
    launchDone: 'Sexta marcha engranada. Aceleración completa.',
    launchAbort: 'Secuencia de lanzamiento cancelada.',
    launchNone: 'No hay ninguna secuencia de lanzamiento en curso.',
    lang: 'Cambiando a español.',
    rpm: 'Ajustando el motor a {n} rpm, señor.',
    up: 'Subiendo marcha.',
    down: 'Bajando marcha.',
    idle: 'Volviendo al ralentí.',
    rev: 'Acelerador a fondo. Sujétese, señor.',
    pause: 'Simulación en pausa.',
    play: 'Simulación en marcha.',
    arOn: 'Cámara activada, señor. Seguimiento de manos en línea.',
    arOff: 'En espera.',
    explode: 'Separando componentes, señor.',
    assemble: 'Reensamblando el motor.',
    cutaway: 'Activando la vista en corte.',
    theme: '{name} activado.',
    preset: 'Perfil {name} cargado.',
    overheat: 'Advertencia: las paredes del cilindro superarán los límites térmicos.',
    tour: 'Iniciando la visita guiada, señor.',
    help: 'A su servicio, señor.',
    uiShow: 'Interfaz restaurada.',
    uiHide: 'Modo presentación, señor.',
    slow: 'Cámara lenta, señor.',
    real: 'De vuelta a tiempo real.',
  },
};

const MAT_NAME: Record<JarvisLang, Record<CylinderMaterialId, string>> = {
  en: { aluminum_alloy: 'Aluminum alloy', cast_iron: 'Cast iron', forged_steel: 'Forged steel', titanium: 'Titanium' },
  fil: { aluminum_alloy: 'Aluminum alloy', cast_iron: 'Cast iron', forged_steel: 'Forged steel', titanium: 'Titanium' },
  ja: { aluminum_alloy: 'アルミ合金', cast_iron: '鋳鉄', forged_steel: '鍛造鋼', titanium: 'チタン' },
  es: { aluminum_alloy: 'Aleación de aluminio', cast_iron: 'Hierro fundido', forged_steel: 'Acero forjado', titanium: 'Titanio' },
};

const GEAR_LABEL: Record<JarvisLang, (g: Gear) => string> = {
  en: (g) => (g === 'N' ? 'neutral' : `gear ${g}`),
  fil: (g) => (g === 'N' ? 'neutral' : `kambyo ${g}`),
  ja: (g) => (g === 'N' ? 'ニュートラル' : `${g}速`),
  es: (g) => (g === 'N' ? 'punto muerto' : `marcha ${g}`),
};

type Vars = Record<string, string | number>;

function fmtIn(lang: JarvisLang, key: TextKey, vars?: Vars): string {
  return TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ''));
}

/** A localized J.A.R.V.I.S. phrase in the active language. */
export function jarvisText(key: TextKey, vars?: Vars): string {
  return fmtIn(currentLang, key, vars);
}

/** The confirmation said right after the language changes, in that language. */
export function languageConfirmation(lang: JarvisLang): string {
  return fmtIn(lang, 'lang');
}

export interface StatusSnapshot {
  rpm: number;
  gear: Gear;
  wallTempK: number;
  efficiencyPct: number;
  /** Wall temperature above the material's service limit */
  overLimit: boolean;
}

/** Live spoken telemetry ("All systems nominal. Currently in gear 3 at 3,200 RPM, ...") in the active language. */
export function buildStatusReport(s: StatusSnapshot): string {
  const locale = JARVIS_LANGS[currentLang].code;
  return jarvisText(s.overLimit ? 'statusWarn' : 'statusOk', {
    g: GEAR_LABEL[currentLang](s.gear),
    rpm: Math.round(s.rpm).toLocaleString(locale),
    temp: Math.round(s.wallTempK),
    eff: s.efficiencyPct.toFixed(1),
  });
}

/* ------------------------------------------------------------------ parsing */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Words that may sit around a spoken number without changing it ("set it to a hundred", "500 rpm"). */
const NUMBER_FILLERS = new Set(['and', 'rpm', 'rpms', 'revs', 'rev', 'r', 'p', 'm', 'to', 'at', 'the', 'of', 'a', 'it', 'is', 'equal', 'set', 'make', 'percent', 'engine']);

/** "3000", "3 thousand", "six thousand five hundred", "thirty five hundred" -> number (null when it is not a number). */
export function parseSpokenNumber(text: string): number | null {
  const tokens = text.split(' ').filter((t) => t && !NUMBER_FILLERS.has(t));
  let total = 0;
  let cur = 0;
  let seen = false;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) cur += Number(t);
    else if (/^\d+k$/.test(t)) cur += Number(t.slice(0, -1)) * 1000;
    else if (t in UNITS) cur += UNITS[t];
    else if (t in TENS) cur += TENS[t];
    else if (t === 'hundred') cur = (cur || 1) * 100;
    else if (t === 'thousand') {
      total += (cur || 1) * 1000;
      cur = 0;
    } else return null;
    seen = true;
  }
  return seen ? total + cur : null;
}

/** Lower-case, accents removed, full-width forms folded, no punctuation, no "hey jarvis" prefix. Keeps letters of every language. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFKC')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\br p ms?\b/g, 'rpm')
    .replace(/(\d)(?=rpms?\b)/g, '$1 ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:hey|okay|ok|oye) )?(?:jarvis\b|ジャービス|ジャーヴィス)\s*/, '')
    .replace(/\s*\bplease$/, '')
    .trim();
}

/** End-of-command trigger: the transcript ends with "peace", "over" or "execute" (any case, trailing punctuation ignored). */
const END_TRIGGER = /(?:^|[\s,.;:!?-]+)(?:peace|over|execute)[\s.,;:!?]*$/i;

export function endsWithTrigger(text: string): boolean {
  return END_TRIGGER.test(text);
}

function stripTrigger(text: string): string {
  return text.replace(END_TRIGGER, '').trim();
}

type Rule = [RegExp, (m: RegExpMatchArray) => JarvisCommand | null];

const t = (key: TextKey, vars?: Vars): string => jarvisText(key, vars);
const theme = (th: Extract<JarvisAction, { kind: 'theme' }>['theme'], name: string): JarvisCommand => ({ action: { kind: 'theme', theme: th }, reply: t('theme', { name }) });
const preset = (id: Extract<JarvisAction, { kind: 'preset' }>['id'], name: string): JarvisCommand => ({ action: { kind: 'preset', id }, reply: t('preset', { name }) });
const talk = (topic: Extract<JarvisAction, { kind: 'talk' }>['topic']): JarvisCommand => ({ action: { kind: 'talk', topic }, reply: t(topic) });
const heat = (value: number): JarvisCommand => ({ action: { kind: 'heat', value }, reply: t('heat', { n: value }) });
const launch = (on: boolean): JarvisCommand => ({ action: { kind: 'launch', on }, reply: t(on ? 'launch' : 'launchAbort') });
const lang = (l: JarvisLang): JarvisCommand => ({ action: { kind: 'lang', lang: l }, reply: fmtIn(l, 'lang') });
const material = (id: CylinderMaterialId): JarvisCommand => {
  const spec = CYLINDER_MATERIALS[id];
  return { action: { kind: 'material', id }, reply: t('material', { name: MAT_NAME[currentLang][id], k: spec.conductivityWmK, t: spec.maxServiceTempK }) };
};
const gearCmd = (g: Gear): JarvisCommand => ({ action: { kind: 'gear', gear: g }, reply: g === 'N' ? t('neutral') : t('gear', { n: g }) });

const GEAR_WORDS: Record<string, Gear> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6,
  uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
  primera: 1, segunda: 2, tercera: 3, cuarta: 4, quinta: 5, sexta: 6,
  dalawa: 2, tatlo: 3, apat: 4, lima: 5, anim: 6,
  unang: 1, ikalawang: 2, pangalawang: 2, ikatlong: 3, pangatlong: 3, 'ikaapat na': 4, ikalimang: 5, 'ikaanim na': 6,
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6,
};
const toGear = (w: string | undefined): Gear | null => {
  if (!w) return null;
  if (/^[1-6]$/.test(w)) return Number(w) as Gear;
  return GEAR_WORDS[w] ?? null;
};

const NUM = 'one|two|three|four|five|six|[1-6]';
const ORD = 'first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th';
const stripPercent = (s: string): string => s.replace(/\s*(?:percent|por ciento|porsyento|porsiyento|パーセント)$/, '').trim();

/** Order matters: the first rule that matches wins (so "mask off" is tested before "mask on", presets before "idle"). Aliases for every language live side by side. */
const RULES: Rule[] = [
  [/\b(?:what can you do|what can i say|what do you do|suggestions?|help|ayuda|tulong)\b|ヘルプ/, () => ({ action: { kind: 'suggest' }, reply: t('help') })],

  // Small talk
  [/\b(?:how are you|how s it going|how you doing|status(?: report)?|system (?:report|status)|diagnostics?|kumusta ka|kamusta ka|ulat ng sistema|como estas|que tal|estado(?: del sistema)?|informe del sistema|reporte del sistema)\b|調子|状況|ステータス|システムレポート|元気/, () => ({ action: { kind: 'status' }, reply: '' })],
  [/^(?:good morning|magandang umaga|buenos dias|おはよう(?:ございます)?)(?: ?(?:jarvis|ジャービス|there))?$/, () => talk('morning')],
  [/^(?:good afternoon|magandang hapon|buenas tardes)(?: ?(?:jarvis|ジャービス|there))?$/, () => talk('afternoon')],
  [/^(?:good evening|magandang gabi|buenas noches|こんばんは)(?: ?(?:jarvis|ジャービス|there))?$/, () => talk('evening')],
  [/^(?:hello|hi|hey|yo|howdy|greetings|good day|kumusta|kamusta|hola|こんにちは|ハロー)(?: ?(?:jarvis|ジャービス|there))?$/, () => talk('hello')],
  [/\b(?:thank you|thanks|thank u|salamat|maraming salamat|gracias|muchas gracias)\b|ありがとう/, () => talk('thanks')],
  [/\b(?:who (?:made|built|created|programmed|designed) you|who are you|what are you|your name|sino ka|sino (?:ang )?(?:gumawa|lumikha)|quien eres|quien te (?:creo|hizo|construyo))\b|誰が作|あなたは誰|あなたは何者/, () => talk('who')],

  // Language
  [
    /\b(?:speak|talk|switch to|change language to|use|language|habla|hablar|magsalita ng|mag)\s*(?:in |en )?(english|tagalog|filipino|japanese|spanish|espanol|ingles|ingles)\b|日本語|英語|スペイン語|タガログ語|フィリピン語/,
    (m) => {
      const w = m[0];
      if (/tagalog|filipino|タガログ|フィリピン/.test(w)) return lang('fil');
      if (/japanese|日本語/.test(w)) return lang('ja');
      if (/spanish|espanol|スペイン/.test(w)) return lang('es');
      return lang('en');
    },
  ],

  // Launch control (abort is tested first: "abort launch sequence" contains "launch sequence")
  [/\b(?:abort|cancel)(?: (?:the )?(?:launch|run|sequence|pull))?\b|^stop$|\b(?:stop|end) (?:the )?(?:launch|run|pull)\b|\bcancelar lanzamiento\b|\babortar\b|\bkanselahin\b|\bihinto(?: ang)? launch\b|中止|キャンセル/, () => launch(false)],
  [/\b(?:launch control|launch sequence|drag run|drag race|gear pull|redline pull|shift (?:1|one) to (?:6|six)|first to sixth|control de lanzamiento|carrera de arrastre|simulan ang launch)\b|ローンチコントロール|ドラッグラン|ギアプル/, () => launch(true)],

  [/\b(?:guided tour|start (?:the )?tour|defense tour|walk ?through|visita guiada)\b|ガイドツアー/, () => ({ action: { kind: 'tour' }, reply: t('tour') })],

  [/\b(?:mask off|disengage (?:ar|mask)|hands? control off|camera off|hand tracking off|(?:isara|patayin)(?: ang)? (?:kamera|camera)|(?:apaga|cierra|desactiva)(?: la)? camara)\b|カメラ(?:を)?(?:オフ|閉|消)/, () => ({ action: { kind: 'ar', on: false }, reply: t('arOff') })],
  [/\b(?:mask on|engage (?:ar|mask)|hands? control on|camera on|hand tracking on|buksan(?: ang)? (?:kamera|camera)|(?:activa|enciende|abre)(?: la)? camara)\b|カメラ(?:を)?(?:オン|開|つけ)/, () => ({ action: { kind: 'ar', on: true }, reply: t('arOn') })],

  [/\b(?:(?:thermal )?over ?heat|sobra(?:ng)? init|sobrecalent\w*)\b|オーバーヒート|過熱/, () => ({ action: { kind: 'preset', id: 'thermal-overheat' }, reply: t('overheat') })],
  [/\bpeak efficiency\b/, () => preset('peak-efficiency', 'Peak efficiency')],
  [/\bcold idle\b/, () => preset('cold-idle', 'Cold idle')],
  [/\bhigh conduction\b/, () => preset('high-conduction', 'High conduction')],

  [
    /\b(?:(?:set|change|put|make|adjust|bring|take|go)\s+)?(?:(?:it|the|engine)\s+)*(?:rpms?|revs?)(?:\s+(?:to|at|of|up to|equal to))?\s+(.+)$|^(.+?)\s+(?:rpms?|revs)$/,
    (m) => {
      const n = parseSpokenNumber((m[1] ?? m[2] ?? '').trim());
      if (n === null) return null;
      const value = Math.round(Math.min(RPM_MAX, Math.max(RPM_MIN, n)));
      return { action: { kind: 'rpm', value }, reply: t('rpm', { n: value }) };
    },
  ],

  // Throttle / heat input Q_in (20..150 %)
  [/\b(?:full|max(?:imum)?) heat\b|\bbuong init\b|\bcalor maximo\b|フルヒート/, () => heat(FULL_HEAT_PCT)],
  [/\b(?:low|min(?:imum)?) heat\b|\bmababang init\b|\bcalor bajo\b|ローヒート/, () => heat(LOW_HEAT_PCT)],
  [
    /\b(?:(?:set|change|put|make|adjust|ilagay|fija|pon)\s+)?(?:the\s+)?(?:heat(?: input)?|throttle|init|calor|acelerador|potencia)(?:\s+(?:to|at|a|sa))?\s+(.+)$|^(.+?)\s+(?:percent\s+)?(?:heat|throttle)$|(?:ヒート|スロットル)(?:を)?(.+)$/,
    (m) => {
      const n = parseSpokenNumber(stripPercent((m[1] ?? m[2] ?? m[3] ?? '').trim()));
      if (n === null) return null;
      const L = ENGINE_PARAM_LIMITS.heatInputPct;
      return heat(Math.round(Math.min(L.max, Math.max(L.min, n))));
    },
  ],

  // Cylinder materials
  [/\b(?:titanium|titanio|titaniyum)\b|チタン/, () => material('titanium')],
  [/\b(?:forged steel|steel|acero|bakal)\b|スチール|鋼/, () => material('forged_steel')],
  [/\b(?:cast iron|hierro(?: fundido)?|iron)\b|鋳鉄/, () => material('cast_iron')],
  [/\balumin(?:um|ium|io)(?: alloy)?\b|アルミ/, () => material('aluminum_alloy')],

  [/\b(?:ultra)\b/, () => theme('ultra', 'Ultra thermal telemetry')],
  [/\bred room\b/, () => theme('red', 'Red Room protocol')],
  [/\b(?:deep space|dark (?:theme|mode))\b/, () => theme('dark', 'Deep Space')],
  [/\bmoss(?: green)?\b/, () => theme('moss', 'Moss Green')],
  [/\bchristmas\b/, () => theme('christmas', 'Festive mode')],
  [/\blight (?:theme|mode)\b/, () => theme('light', 'Light theme')],

  [/\bexplode(?:d)?\b/, () => ({ action: { kind: 'view', view: 'exploded' }, reply: t('explode') })],
  [/\b(?:assemble|normal view)\b/, () => ({ action: { kind: 'view', view: 'normal' }, reply: t('assemble') })],
  [/\bcut ?away\b/, () => ({ action: { kind: 'view', view: 'cutaway' }, reply: t('cutaway') })],

  // Transmission: neutral, direct gear selection 1-6, then shift up / down
  [/\b(?:neutral|punto muerto|walang kambyo)\b|ニュートラル/, () => gearCmd('N')],
  [
    new RegExp(
      `\\b(?:(${ORD})\\s+gear|gear\\s+(${NUM})|(?:shift|go|change)\\s+(?:in)?to\\s+(?:gear\\s+)?(${NUM}|${ORD})|(primera|segunda|tercera|cuarta|quinta|sexta)\\s+(?:marcha|velocidad)|(?:marcha|velocidad)\\s+(uno|dos|tres|cuatro|cinco|seis|[1-6])|(unang|ikalawang|pangalawang|ikatlong|pangatlong|ikaapat na|ikalimang|ikaanim na)\\s+kambyo|kambyo\\s+(${NUM}|dalawa|tatlo|apat|lima|anim))\\b|([1-6])速|ギア\\s?([1-6])|([一二三四五六])速`
    ),
    (m) => {
      const g = toGear(m.slice(1).find((x) => !!x));
      return g === null ? null : gearCmd(g);
    },
  ],
  [/\b(?:shift up|gear up|up ?shift|taas(?: ang)? kambyo|itaas(?: ang)? kambyo|sub(?:e|ir) (?:la )?marcha|cambio arriba)\b|シフトアップ|ギアアップ/, () => ({ action: { kind: 'shift', dir: 1 }, reply: t('up') })],
  [/\b(?:shift down|gear down|down ?shift|baba(?: ang)? kambyo|ibaba(?: ang)? kambyo|baja(?:r)? (?:la )?marcha|cambio abajo)\b|シフトダウン|ギアダウン/, () => ({ action: { kind: 'shift', dir: -1 }, reply: t('down') })],

  [/\bslow ?(?:motion|mo)\b|camara lenta|スローモーション/, () => ({ action: { kind: 'timeScale', value: 0.25 }, reply: t('slow') })],
  [/\b(?:normal|full) speed\b|\breal ?time\b|tiempo real|通常速度/, () => ({ action: { kind: 'timeScale', value: 1 }, reply: t('real') })],

  [/\b(?:show (?:the )?(?:ui|interface|panels)|exit presentation(?: mode)?|leave presentation(?: mode)?)\b/, () => ({ action: { kind: 'ui', hidden: false }, reply: t('uiShow') })],
  [/\b(?:hide (?:the )?(?:ui|interface|panels)|presentation mode|modo presentacion)\b/, () => ({ action: { kind: 'ui', hidden: true }, reply: t('uiHide') })],

  [/\b(?:rev|revs|full throttle|red ?line|a fondo)\b|全開/, () => ({ action: { kind: 'rpm', value: REV_COMMAND_RPM }, reply: t('rev') })],
  [/\b(?:idle|ralenti)\b|アイドリング/, () => ({ action: { kind: 'rpm', value: IDLE_COMMAND_RPM }, reply: t('idle') })],

  [/\b(?:pause|freeze|stop (?:the )?simulation|pausa)\b|一時停止|ポーズ/, () => ({ action: { kind: 'play', on: false }, reply: t('pause') })],
  [/\b(?:play|resume|unpause|reanudar|ituloy|start(?: (?:the )?simulation)?)\b|再開/, () => ({ action: { kind: 'play', on: true }, reply: t('play') })],
];

/** Turns what was heard (\"Hey Jarvis, set RPM to 3,000\") into a command, or null when nothing matches. Just \"Jarvis\" asks for suggestions; \"Hey Jarvis\" is a greeting. */
export function parseJarvisCommand(heard: string): JarvisCommand | null {
  const spoken = stripTrigger(heard);
  const text = normalize(spoken);
  if (!text) {
    const bare = spoken.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (/^hey jarvis$/.test(bare)) return talk('hello');
    return /^(?:(?:okay|ok) )?(?:jarvis|ジャービス|ジャーヴィス)$/.test(bare) ? { action: { kind: 'suggest' }, reply: t('help') } : null;
  }
  for (const [re, build] of RULES) {
    const m = text.match(re);
    if (m) {
      const cmd = build(m);
      if (cmd) return cmd;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ banter */

/** Playful replies for speech that is not a command, per language (rotated at random, never the same line twice in a row). */
const BANTER: Record<JarvisLang, string[]> = {
  en: [
    "I didn't quite catch that. Speak up, little cutie.",
    "Aren't you speaking, little cutie? Try saying 'Jarvis, what can you do?'",
    'My acoustic sensors are puzzled by that one. Care to rephrase?',
    'Fascinating words, though sadly not in my engine command matrix.',
  ],
  fil: [
    'Hindi ko masyadong nakuha iyon. Magsalita ka nang malinaw, cutie.',
    "Nagsasalita ka ba, little cutie? Subukan mong sabihin ang 'taas kambyo'.",
    'Naguguluhan ang mga sensor ko sa sinabi mo. Pwede mo bang ulitin?',
    'Nakakaintriga ang mga salita mo, pero wala iyan sa command matrix ng makina ko.',
  ],
  ja: [
    'よく聞き取れませんでした。もう少し大きな声でお願いします、かわいい方。',
    '話していますか、かわいい方？「ジャービス、何ができる？」と言ってみてください。',
    '音響センサーが混乱しています。言い換えていただけますか？',
    '興味深いお言葉ですが、残念ながらエンジンのコマンド表にはありません。',
  ],
  es: [
    'No lo capté del todo. Habla más fuerte, pequeño cutie.',
    "¿No estás hablando, pequeño cutie? Prueba a decir 'Jarvis, ¿qué puedes hacer?'",
    'Mis sensores acústicos están desconcertados. ¿Podrías reformularlo?',
    'Palabras fascinantes, aunque lamentablemente no están en mi matriz de comandos del motor.',
  ],
};

const IDLE_LINES: Record<JarvisLang, string> = {
  en: "Aren't you speaking, little cutie? Systems are standing by.",
  fil: 'Hindi ka ba magsasalita, little cutie? Nakahanda ang mga sistema.',
  ja: 'お話しにならないのですか、かわいい方？システムは待機中です。',
  es: '¿No vas a hablar, pequeño cutie? Los sistemas están en espera.',
};

export const BANTER_COOLDOWN_MS = 3500;
let lastBanterAt = -1e9;
let lastBanterIdx = -1;

/** A random banter line for unrecognised speech, or null while the ~3.5 s cooldown is running (background chatter never spams audio). */
export function nextBanter(): string | null {
  const now = performance.now();
  if (now - lastBanterAt < BANTER_COOLDOWN_MS) return null;
  const lines = BANTER[currentLang];
  let i = Math.floor(Math.random() * lines.length);
  if (i === lastBanterIdx) i = (i + 1) % lines.length;
  lastBanterIdx = i;
  lastBanterAt = now;
  return lines[i];
}

/** The soft check-in line for a quiet listening session, in the active language. */
export function idleCheckIn(): string {
  lastBanterAt = performance.now();
  return IDLE_LINES[currentLang];
}

/* ------------------------------------------------------------------ proactive suggestions */

/** Live app state used to pick relevant suggestions. */
export interface JarvisContext {
  arOn: boolean;
  rpm: number;
  view: string;
}

export interface JarvisSuggestions {
  spoken: string;
  items: { say: string; why: string }[];
}

/** Three things worth saying right now, based on the current simulation state. */
export function buildSuggestions(ctx?: JarvisContext): JarvisSuggestions {
  const items = [
    ctx?.arOn ? { say: 'mask off', why: 'to release hand controls' } : { say: 'engage AR', why: 'for hand controls' },
    (ctx?.rpm ?? 0) >= 4000 ? { say: 'idle', why: 'to bring the revs down' } : { say: 'thermal overheat', why: 'to test material limits' },
    ctx?.view === 'exploded' ? { say: 'cutaway', why: 'for an inspection view' } : { say: 'guided tour', why: 'for a full walkthrough' },
  ];
  const [a, b, c] = items;
  return { items, spoken: `At your service. You can say '${a.say}' ${a.why}, '${b.say}' ${b.why}, or '${c.say}' ${c.why}.` };
}

/* ------------------------------------------------------------------ spoken confirmations */

/** Upper bound for the "J.A.R.V.I.S. is speaking" mute, in case speechSynthesis never fires onend. */
const SPEAK_SAFETY_MS = 4000;
let speaking = false;
let quietUntil = 0;
let spokeAt = 0;
let speakId = 0;
let lastSpoken = '';
let lastSpokenAt = -1e9;

function plain(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** True while J.A.R.V.I.S. is talking (and a moment after), so the mic does not "hear" its own replies. */
export function isJarvisSpeaking(): boolean {
  const now = performance.now();
  return (speaking && now - spokeAt < SPEAK_SAFETY_MS) || now < quietUntil; // Chrome/macOS WebViews can leave `speaking` stuck: never block the mic longer than this
}

/** True when a transcript is just J.A.R.V.I.S.'s own last reply picked up by the microphone. */
function isJarvisEcho(heard: string): boolean {
  if (performance.now() - lastSpokenAt > 20000) return false;
  const h = plain(heard).replace(/^(?:hey |okay |ok )?jarvis\s*/, '');
  return h.length >= 6 && lastSpoken.includes(h);
}

/** Speaks a short confirmation right away (any pending utterance is cancelled first) in the J.A.R.V.I.S. voice of the active language. */
export function sayJarvis(text: string): void {
  if (!isSpeechSupported()) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const id = ++speakId;
    const u = new SpeechSynthesisUtterance(text);
    const code = JARVIS_LANGS[currentLang].code;
    const voice = resolveJarvisVoice(code);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? code; // no installed voice for this language: the browser picks its default for the tag
    u.rate = currentLang === 'en' ? JARVIS_RATE : 1.02;
    u.pitch = currentLang === 'en' ? JARVIS_PITCH : 1;
    u.volume = 1;
    const done = () => {
      if (id !== speakId) return; // a newer reply replaced this one
      speaking = false;
      quietUntil = performance.now() + 500;
    };
    u.onend = done;
    u.onerror = done;
    speaking = true;
    spokeAt = performance.now();
    lastSpoken = plain(text);
    lastSpokenAt = spokeAt;
    synth.speak(u);
  } catch {
    /* no voice available: the HUD pill still shows the reply */
  }
}

/* ------------------------------------------------------------------ offline Whisper client */

export interface VoiceModelStatus {
  phase: 'idle' | 'loading' | 'downloading' | 'ready' | 'error';
  /** 0..1 while downloading */
  progress: number;
}

type ModelListener = (s: VoiceModelStatus) => void;

class WhisperClient {
  private worker: Worker | null = null;
  private status: VoiceModelStatus = { phase: 'idle', progress: 0 };
  private listeners = new Set<ModelListener>();
  private pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private lastError = '';

  get ready(): boolean {
    return this.status.phase === 'ready';
  }
  get error(): string {
    return this.lastError;
  }
  get current(): VoiceModelStatus {
    return this.status;
  }

  subscribe(l: ModelListener): () => void {
    this.listeners.add(l);
    l(this.status);
    return () => {
      this.listeners.delete(l);
    };
  }

  private set(s: VoiceModelStatus) {
    this.status = s;
    this.listeners.forEach((l) => l(s));
  }

  private fail(message: string) {
    this.lastError = message;
    this.worker?.terminate();
    this.worker = null;
    this.pending.forEach((p) => p.reject(new Error(message)));
    this.pending.clear();
    this.set({ phase: 'error', progress: 0 });
  }

  /** Starts loading (downloads the first time, reads the cache afterwards). Safe to call repeatedly. */
  load(): void {
    if (this.worker || this.status.phase === 'ready') return;
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* optional */
    }
    this.set({ phase: 'loading', progress: 0 });
    const w = new Worker(new URL('../workers/whisperWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WhisperResponse>) => {
      const msg = e.data;
      switch (msg.type) {
        case 'progress':
          this.set({ phase: 'downloading', progress: msg.progress });
          break;
        case 'ready':
          this.set({ phase: 'ready', progress: 1 });
          break;
        case 'result': {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          p?.resolve(msg.text);
          break;
        }
        case 'error':
          if (msg.id !== undefined) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            p?.reject(new Error(msg.message));
          } else {
            this.fail(msg.message);
          }
          break;
        default:
          break;
      }
    };
    w.onerror = (e) => this.fail(e.message || 'The voice worker crashed.');
    this.worker = w;
    const req: WhisperRequest = { type: 'load', wasmBase: new URL('./', document.baseURI).href };
    w.postMessage(req);
  }

  transcribe(audio: Float32Array): Promise<string> {
    const w = this.worker;
    if (!w || !this.ready) return Promise.reject(new Error('The offline voice model is not ready.'));
    const id = this.nextId++;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const req: WhisperRequest = { type: 'transcribe', id, audio };
      w.postMessage(req, [audio.buffer as ArrayBuffer]);
    });
  }
}

const whisper = new WhisperClient();

/** Subscribes to the offline voice model status (idle / loading / downloading / ready / error). */
export function subscribeVoiceModel(cb: ModelListener): () => void {
  return whisper.subscribe(cb);
}

/* ------------------------------------------------------------------ hybrid listener */

/** Browser SpeechRecognition (fast, needs the speech service online). */
interface JarvisAlternative {
  transcript: string;
}
interface JarvisResult {
  isFinal: boolean;
  length: number;
  [index: number]: JarvisAlternative;
}
interface JarvisResultEvent {
  resultIndex: number;
  results: { length: number; [index: number]: JarvisResult };
}
interface JarvisRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: JarvisResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  abort(): void;
}
type JarvisRecognitionCtor = new () => JarvisRecognition;

function getRecognitionCtor(): JarvisRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: JarvisRecognitionCtor; webkitSpeechRecognition?: JarvisRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function hasMic(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

/** The Voice button is available wherever a recogniser or the microphone API exists (desktop, VS Code, Tauri, Android). */
export function isVoiceCommandSupported(): boolean {
  return hasMic() || getRecognitionCtor() !== null;
}

export type VoiceMode = 'fast' | 'offline';

const TARGET_RATE = 16000;
const FRAME_SIZE = 2048;
const MIN_SPEECH_S = 0.4;
const MAX_SPEECH_S = 2.5; // force-flush so noisy rooms never leave the recorder stuck
const SILENCE_S = 0.35;
const CALIBRATION_S = 0.4;
/** Pause before a command heard without the "peace" trigger runs on its own. */
const INTERIM_DEBOUNCE_MS = 450;
const PRE_ROLL_S = 0.25;
const MIN_THRESHOLD = 0.015; // RMS (0..1) a voice must exceed
const NOISE_MARGIN = 2.4; // threshold = max(MIN_THRESHOLD, ambient noise x this)

const MIC_CONSTRAINTS: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };
const IS_SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|edg).)*safari/i.test(navigator.userAgent);

/** RMS (0..~0.5) -> 0..1 for the level meter. */
function toLevel(rms: number): number {
  return Math.min(1, Math.sqrt(rms) * 2.2);
}

function cmdKey(cmd: JarvisCommand): string {
  return JSON.stringify(cmd.action);
}

/** Whisper writes sound effects like "[BLANK_AUDIO]", "(music)" or "*click*": not speech. */
function cleanTranscript(text: string): string {
  return text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim();
}

function concat(parts: Float32Array[], total: number): Float32Array {
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface JarvisListenerEvents {
  /** Final phrases heard (best guess first) */
  onHeard: (alternatives: string[]) => void;
  onListening: (listening: boolean) => void;
  /** Which engine is active */
  onMode: (mode: VoiceMode) => void;
  /** Live (not yet final) words while the user is still speaking; '' clears it */
  onInterimTranscript?: (text: string) => void;
  /** Normalised microphone level 0..1 (about 20 times per second) */
  onAudioLevel?: (level: number) => void;
  /** `fatal` = listening stopped for good (permission denied, no mic, model failed...) */
  onError: (message: string, fatal: boolean) => void;
}

/**
 * Hybrid listener. Starts with the browser's SpeechRecognition when online; on any recogniser error, when the
 * connection drops, or where it does not exist at all, it switches to offline Whisper without stopping.
 */
export class JarvisListener {
  private active = false;
  private mode: VoiceMode | null = null;
  private session = 0;

  // fast (SpeechRecognition)
  private rec: JarvisRecognition | null = null;
  private fastTimer = 0;
  private preloadTimer = 0;
  private startedAt = 0;
  private quickEnds = 0;
  private watchTimer = 0;
  private interimTimer = 0;
  private recGen = 0;
  private started = false;
  private sessionResults = 0;
  private emptyRuns = 0;
  private voiceSeen = false;
  private pendingKey = '';
  private firedIdx = -1;
  private firedKey = '';
  private meter: { stream: MediaStream; ctx: AudioContext; timer: number } | null = null;
  private meterGen = 0;

  // offline (Whisper)
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private proc: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private unsub: (() => void) | null = null;
  private ratio = 3;
  private tail: Float32Array = new Float32Array(0);
  private frac = 0;
  private noise = 0.005;
  private calibSum = 0;
  private calibSamples = 0;
  private minRms = Infinity;
  private recording = false;
  private chunks: Float32Array[] = [];
  private total = 0;
  private silent = 0;
  private preRoll: Float32Array[] = [];
  private preRollLen = 0;
  private busy = false;
  private queued: Float32Array | null = null;

  constructor(private readonly events: JarvisListenerEvents, private lang = 'en-US') {}

  /** Switches the recognition language (BCP-47). Fast mode restarts its recogniser with the new `lang`; offline Whisper stays English-only. */
  setLang(lang: string): void {
    if (lang === this.lang) return;
    this.lang = lang;
    const Ctor = getRecognitionCtor();
    if (this.active && this.mode === 'fast' && Ctor) {
      window.clearTimeout(this.fastTimer);
      this.recGen++;
      this.dropRec();
      this.fastTimer = window.setTimeout(() => this.beginFast(Ctor), 120);
    }
  }

  get isActive(): boolean {
    return this.active;
  }

  /** Call from a click / tap so the browser can show its microphone prompt. */
  start(): boolean {
    if (!isVoiceCommandSupported()) {
      this.events.onError('Voice commands need microphone access, which is not available here.', true);
      return false;
    }
    this.active = true;
    const Ctor = getRecognitionCtor();
    if (Ctor && navigator.onLine) this.startFast(Ctor);
    else this.startOffline();
    return true;
  }

  stop(): void {
    this.active = false;
    this.session++;
    this.mode = null;
    this.teardownFast();
    this.teardownOffline();
    this.events.onAudioLevel?.(0);
    this.events.onInterimTranscript?.('');
    this.events.onListening(false);
  }

  private emitHeard(alts: string[]): void {
    if (!this.active || alts.length === 0 || isJarvisSpeaking() || isJarvisEcho(alts[0])) return;
    this.events.onHeard(alts);
  }

  /** Seamless hand-over to Whisper (keeps `active`, the UI just changes its label). */
  private switchToOffline(): void {
    if (!this.active || this.mode === 'offline') return;
    this.teardownFast();
    this.startOffline();
  }

  /* ---------------------------------------------------------------- fast online */

  private readonly onOffline = (): void => this.switchToOffline();

  private startFast(Ctor: JarvisRecognitionCtor): void {
    this.mode = 'fast';
    this.events.onMode('fast');
    this.quickEnds = 0;
    this.emptyRuns = 0;
    this.voiceSeen = false;
    window.addEventListener('offline', this.onOffline);
    // Warm the Whisper cache in the background so the offline fallback is instant (and works in Airplane Mode later)
    this.preloadTimer = window.setTimeout(() => whisper.load(), 4000);
    void this.openMeter();
    this.beginFast(Ctor);
  }

  private dropRec(): void {
    window.clearTimeout(this.watchTimer);
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onstart = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
  }

  private teardownFast(): void {
    window.removeEventListener('offline', this.onOffline);
    window.clearTimeout(this.fastTimer);
    window.clearTimeout(this.preloadTimer);
    window.clearTimeout(this.interimTimer);
    this.recGen++;
    this.dropRec();
    this.closeMeter();
  }

  /** Level meter for fast mode: a second, read-only microphone stream into an AnalyserNode (skipped on Safari, where it can disturb recognition). */
  private async openMeter(): Promise<void> {
    if (!hasMic() || IS_SAFARI || this.meter) return;
    const gen = ++this.meterGen;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (!this.active || this.mode !== 'fast' || gen !== this.meterGen) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new Ctor();
      await ctx.resume().catch(() => undefined);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const level = toLevel(Math.sqrt(sum / data.length));
        if (level > 0.35 && !isJarvisSpeaking()) this.voiceSeen = true;
        this.events.onAudioLevel?.(level);
      }, 50);
      this.meter = { stream, ctx, timer };
    } catch {
      /* the meter is optional: recognition still works without it */
    }
  }

  private closeMeter(): void {
    this.meterGen++;
    const m = this.meter;
    this.meter = null;
    if (m) {
      window.clearInterval(m.timer);
      m.stream.getTracks().forEach((t) => t.stop());
      void m.ctx.close().catch(() => undefined);
    }
    this.events.onAudioLevel?.(0);
  }

  private handleFastResult(i: number, r: JarvisResult, gen: number): void {
    const alts: string[] = [];
    for (let a = 0; a < r.length; a++) {
      const t = r[a].transcript.trim();
      if (t) alts.push(t);
    }
    if (alts.length === 0) return;
    this.sessionResults++;
    this.emptyRuns = 0;
    this.voiceSeen = false;

    if (!r.isFinal) {
      const text = alts[0];
      if (isJarvisSpeaking() || isJarvisEcho(text)) return;
      this.events.onInterimTranscript?.(text);
      if (this.firedIdx === i) return; // this utterance already triggered its command
      const cmd = parseJarvisCommand(text);
      if (!cmd || cmd.action.kind === 'suggest') {
        // nothing to run yet (or a bare "Jarvis" that may still grow into a command): wait for more words
        window.clearTimeout(this.interimTimer);
        this.pendingKey = '';
        return;
      }
      const key = cmdKey(cmd);
      const triggered = endsWithTrigger(text); // "... peace" / "over" / "execute": run with no delay
      if (!triggered && key === this.pendingKey) return; // same candidate already waiting for its debounce
      this.pendingKey = key;
      window.clearTimeout(this.interimTimer);
      const fire = (): void => {
        if (!this.active || this.mode !== 'fast' || gen !== this.recGen) return;
        this.firedIdx = i;
        this.firedKey = key;
        this.pendingKey = '';
        this.events.onInterimTranscript?.('');
        this.emitHeard([text]);
      };
      if (triggered) fire();
      else this.interimTimer = window.setTimeout(fire, INTERIM_DEBOUNCE_MS);
      return;
    }

    window.clearTimeout(this.interimTimer);
    this.pendingKey = '';
    this.events.onInterimTranscript?.('');
    if (this.firedIdx === i) {
      this.firedIdx = -1;
      for (const alt of alts) {
        const cmd = parseJarvisCommand(alt);
        if (cmd) {
          if (cmdKey(cmd) === this.firedKey) return; // already done from the interim transcript
          break;
        }
      }
    }
    this.emitHeard(alts);
  }

  private beginFast(Ctor: JarvisRecognitionCtor): void {
    if (!this.active || this.mode !== 'fast' || this.rec) return;
    const gen = ++this.recGen;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.lang;
    rec.maxAlternatives = 3;
    this.sessionResults = 0;
    this.firedIdx = -1;
    this.firedKey = '';
    this.pendingKey = '';
    this.started = false;
    rec.onstart = () => {
      this.started = true;
      window.clearTimeout(this.watchTimer);
      this.events.onListening(true);
    };
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) this.handleFastResult(i, e.results[i], gen);
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // normal: onend restarts the session
      this.switchToOffline(); // network, service-not-allowed, not-allowed, language-not-supported...
    };
    rec.onend = () => {
      window.clearTimeout(this.watchTimer);
      this.rec = null;
      if (!this.active || this.mode !== 'fast') return;
      const quick = performance.now() - this.startedAt < 1500;
      this.quickEnds = quick ? this.quickEnds + 1 : 0;
      this.emptyRuns = this.sessionResults === 0 ? this.emptyRuns + 1 : 0;
      // Keeps ending at once, or the mic hears speech but the recogniser never returns text: use Whisper instead
      if (this.quickEnds >= 4 || (this.emptyRuns >= 4 && this.voiceSeen)) {
        this.switchToOffline();
        return;
      }
      this.fastTimer = window.setTimeout(() => this.beginFast(Ctor), quick ? Math.min(2000, 150 * 2 ** this.quickEnds) : 60);
    };
    this.rec = rec;
    this.startedAt = performance.now();
    // Watchdog: a session that never reports "started" is aborted and restarted instead of hanging in "Listening..."
    this.watchTimer = window.setTimeout(() => {
      if (!this.active || this.mode !== 'fast' || this.started || gen !== this.recGen) return;
      this.dropRec();
      this.quickEnds++;
      if (this.quickEnds >= 3) this.switchToOffline();
      else this.fastTimer = window.setTimeout(() => this.beginFast(Ctor), 150);
    }, 10000);
    try {
      rec.start();
    } catch {
      this.dropRec();
      this.switchToOffline();
    }
  }

  /* ---------------------------------------------------------------- offline whisper */

  private startOffline(): void {
    if (!hasMic()) {
      this.active = false;
      this.mode = null;
      this.events.onError('Offline voice needs microphone access, which is not available here.', true);
      return;
    }
    this.mode = 'offline';
    this.events.onMode('offline');
    const session = ++this.session;
    whisper.load();
    this.unsub?.();
    this.unsub = whisper.subscribe((s) => {
      if (s.phase === 'error' && this.active && session === this.session) {
        this.events.onError(`Offline voice model failed to load: ${whisper.error || 'unknown error'}`, true);
        this.stop();
      }
    });
    void this.openMic(session);
  }

  private teardownOffline(): void {
    this.unsub?.();
    this.unsub = null;
    this.closeMic();
    this.resetVad();
    this.queued = null;
    this.events.onAudioLevel?.(0);
  }

  private async openMic(session: number): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (!this.active || session !== this.session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('AudioContext is not available.');
      const audioCtx = new Ctor();
      await audioCtx.resume().catch(() => undefined);
      if (audioCtx.state !== 'running') {
        const resume = () => void audioCtx.resume().catch(() => undefined);
        document.addEventListener('pointerdown', resume, { once: true });
        this.events.onError('Audio is paused by the browser. Tap anywhere to enable the microphone.', false);
      }
      this.stream = stream;
      this.calibSum = 0;
      this.calibSamples = 0;
      this.noise = 0.005;
      this.audioCtx = audioCtx;
      this.ratio = audioCtx.sampleRate / TARGET_RATE;
      this.tail = new Float32Array(0);
      this.frac = 0;
      const source = audioCtx.createMediaStreamSource(stream);
      const proc = audioCtx.createScriptProcessor(FRAME_SIZE, 1, 1);
      const sink = audioCtx.createGain();
      sink.gain.value = 0; // keeps the processor running without playing the mic back
      proc.onaudioprocess = (e) => this.onFrame(e.inputBuffer.getChannelData(0));
      source.connect(proc);
      proc.connect(sink);
      sink.connect(audioCtx.destination);
      this.source = source;
      this.proc = proc;
      this.sink = sink;
      this.events.onListening(true);
    } catch (err) {
      if (session !== this.session) return;
      this.active = false;
      this.mode = null;
      this.teardownOffline();
      const name = err instanceof DOMException ? err.name : '';
      const msg =
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Microphone access is blocked. Allow the microphone for this page, then tap Voice again.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No microphone was found.'
            : `Could not open the microphone: ${err instanceof Error ? err.message : String(err)}`;
      this.events.onError(msg, true);
    }
  }

  private closeMic(): void {
    if (this.proc) this.proc.onaudioprocess = null;
    try {
      this.source?.disconnect();
      this.proc?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.audioCtx?.close().catch(() => undefined);
    this.source = null;
    this.proc = null;
    this.sink = null;
    this.stream = null;
    this.audioCtx = null;
  }

  /** Box-filter downsample from the device rate to 16 kHz mono, carrying leftover samples between frames. */
  private downsample(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.tail.length + input.length);
    buf.set(this.tail, 0);
    buf.set(input, this.tail.length);
    const out = new Float32Array(Math.ceil(buf.length / this.ratio));
    let n = 0;
    let pos = this.frac;
    while (pos + this.ratio <= buf.length) {
      const a = Math.floor(pos);
      const b = Math.max(a + 1, Math.floor(pos + this.ratio));
      let sum = 0;
      for (let i = a; i < b; i++) sum += buf[i];
      out[n++] = sum / (b - a);
      pos += this.ratio;
    }
    const cut = Math.floor(pos);
    this.tail = buf.slice(cut);
    this.frac = pos - cut;
    return out.subarray(0, n);
  }

  private resetVad(): void {
    this.recording = false;
    this.chunks = [];
    this.total = 0;
    this.silent = 0;
    this.preRoll = [];
    this.preRollLen = 0;
  }

  private onFrame(raw: Float32Array): void {
    const frame = this.downsample(raw);
    if (frame.length === 0) return;
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.events.onAudioLevel?.(toLevel(rms));

    // Never listen while J.A.R.V.I.S. speaks
    if (isJarvisSpeaking()) {
      this.resetVad();
      return;
    }
    // Calibrate the ambient noise floor (engine audio, BGM, fans) during the first 0.4 s
    if (this.calibSamples < CALIBRATION_S * TARGET_RATE) {
      this.calibSum += rms * frame.length;
      this.calibSamples += frame.length;
      this.noise = Math.max(0.002, this.calibSum / this.calibSamples);
      return;
    }
    if (!whisper.ready) {
      this.resetVad();
      return;
    }
    const threshold = Math.max(MIN_THRESHOLD, this.noise * NOISE_MARGIN);

    if (!this.recording) {
      if (rms < threshold) this.noise = this.noise * 0.97 + rms * 0.03; // adapt slowly while idle
      this.preRoll.push(frame);
      this.preRollLen += frame.length;
      while (this.preRollLen > PRE_ROLL_S * TARGET_RATE && this.preRoll.length > 1) this.preRollLen -= this.preRoll.shift()!.length;
      if (rms > threshold) {
        this.recording = true;
        this.chunks = this.preRoll;
        this.total = this.preRollLen;
        this.silent = 0;
        this.minRms = rms;
        this.preRoll = [];
        this.preRollLen = 0;
      }
      return;
    }

    this.chunks.push(frame);
    this.total += frame.length;
    this.minRms = Math.min(this.minRms, rms);
    this.silent = rms > threshold * 0.7 ? 0 : this.silent + frame.length;
    const forced = this.total >= MAX_SPEECH_S * TARGET_RATE;
    if (this.silent >= SILENCE_S * TARGET_RATE || forced) this.finishPhrase(forced, threshold);
  }

  private finishPhrase(forced: boolean, threshold: number): void {
    const voiced = this.total - this.silent;
    const audio = concat(this.chunks, this.total);
    // A forced flush where the level never dipped means steady background noise: raise the floor so it stops triggering
    if (forced && this.minRms > threshold * 0.7) this.noise = this.minRms;
    this.resetVad();
    if (voiced < MIN_SPEECH_S * TARGET_RATE) return;
    const clip = audio.length > MAX_SPEECH_S * TARGET_RATE ? audio.slice(0, MAX_SPEECH_S * TARGET_RATE) : audio;
    // Light peak normalisation helps quiet microphones
    let peak = 0;
    for (let i = 0; i < clip.length; i++) peak = Math.max(peak, Math.abs(clip[i]));
    if (peak > 0.01 && peak < 0.5) {
      const g = 0.8 / peak;
      for (let i = 0; i < clip.length; i++) clip[i] *= g;
    }
    if (this.busy) this.queued = clip; // keep only the newest phrase while one is being transcribed
    else void this.transcribe(clip);
  }

  private async transcribe(clip: Float32Array): Promise<void> {
    this.busy = true;
    const session = this.session;
    try {
      const text = cleanTranscript(await whisper.transcribe(clip));
      if (session === this.session && text) this.emitHeard([text]);
    } catch (err) {
      if (this.active && session === this.session) this.events.onError(err instanceof Error ? err.message : 'Transcription failed.', false);
    } finally {
      this.busy = false;
      const next = this.queued;
      this.queued = null;
      if (next && this.active) void this.transcribe(next);
    }
  }
}
