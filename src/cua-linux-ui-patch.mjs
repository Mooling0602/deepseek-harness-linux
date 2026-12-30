// DSH's shared Computer Use client renders only macOS and Windows
// permission states and the ui-cua preferences. The Linux driver reports
// AT-SPI and Portal capability instead, and the Linux provider owns
// saveScreenCaptureAuthorization in its own cua-linux Config schema. The
// provider marks it volatile so that it is served through the
// standard configForms service. Add the Linux status card, Linux setup copy,
// a Linux-specific permissions introduction and one preference row that reads
// and writes that form; take the row's title and description from the
// provider's exported locale resources. The host permission schemas and generated codecs are extended by
// cua-linux-permissions-patch.mjs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const providerName = '@deepseek-ai/dsh-cua'

function replace(source, anchor, value, file, expected = 1) {
  const parts = source.split(anchor)
  if (parts.length !== expected + 1) {
    throw new Error(`cua-linux: ${file}: expected ${expected} occurrences of ${JSON.stringify(anchor)}, found ${parts.length - 1}`)
  }
  return parts.join(value)
}

// The shared client ships these eight locale records. The Linux provider
// exports the same eight; its plugin metadata and this preference row both use
// those provider-owned resources.
export const cuaLinuxLanguages = Object.freeze(['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])
const languages = cuaLinuxLanguages

const linuxCopy = {
  en: ['AT-SPI is available', 'AT-SPI is unavailable', 'Enable accessibility in your Linux desktop session, then retry.', 'Screen capture is unavailable. You can still use accessible controls in approved apps.'],
  zh: ['AT-SPI 无障碍服务可用', 'AT-SPI 无障碍服务不可用', '请在当前 Linux 桌面会话中启用无障碍服务，然后重试。', '屏幕捕获不可用，仍可操作已授权应用通过无障碍接口提供的控件。'],
  ja: ['AT-SPI が利用可能です', 'AT-SPI が利用できません', 'Linux デスクトップでアクセシビリティを有効にしてから再試行してください。', '画面キャプチャは利用できません。許可したアプリのアクセシブルな要素は操作できます。'],
  es: ['AT-SPI disponible', 'AT-SPI no disponible', 'Activa la accesibilidad en el escritorio Linux y vuelve a intentarlo.', 'La captura de pantalla no está disponible. Puedes usar controles accesibles de aplicaciones autorizadas.'],
  fr: ['AT-SPI disponible', 'AT-SPI indisponible', 'Activez l’accessibilité sur votre bureau Linux et réessayez.', 'La capture d’écran est indisponible. Les contrôles accessibles des applications autorisées restent disponibles.'],
  de: ['AT-SPI verfügbar', 'AT-SPI nicht verfügbar', 'Aktiviere die Barrierefreiheit auf deinem Linux-Desktop und versuche es erneut.', 'Bildschirmaufnahme nicht verfügbar. Zugängliche Bedienelemente autorisierter Apps sind weiterhin verfügbar.'],
  ru: ['AT-SPI доступен', 'AT-SPI недоступен', 'Включите специальные возможности рабочего стола Linux и попробуйте ещё раз.', 'Захват экрана недоступен. Можно управлять доступными элементами разрешённых приложений.'],
  pt: ['AT-SPI disponível', 'AT-SPI indisponível', 'Ative a acessibilidade no ambiente Linux e tente novamente.', 'A captura de tela está indisponível. Os controles acessíveis de aplicativos autorizados continuam disponíveis.'],
}

const linuxCaptureCopy = {
  en: 'Single-window capture is available. If prompted, select only the requested window. Allow the system mouse and keyboard in Preferences to click and type.',
  zh: '支持单窗口截图。如出现系统选择器，请只选择所请求的窗口。需要在偏好设置中允许使用系统鼠标和键盘，才能点击和输入。',
  ja: '単一ウィンドウの撮影が可能です。選択画面が出たら対象のウィンドウだけを選んでください。クリックと入力には環境設定でシステムのマウスとキーボードを許可してください。',
  es: 'La captura de una ventana está disponible. Si se solicita, elige solo la ventana indicada. Permite el ratón y el teclado del sistema en Preferencias para hacer clic y escribir.',
  fr: 'La capture d’une fenêtre est disponible. Si demandé, sélectionnez uniquement la fenêtre indiquée. Autorisez la souris et le clavier du système dans les préférences pour cliquer et saisir.',
  de: 'Einzelfensteraufnahme verfügbar. Wähle bei Nachfrage nur das angeforderte Fenster. Erlaube Systemmaus und -tastatur in den Einstellungen, um zu klicken und zu tippen.',
  ru: 'Доступен снимок одного окна. При запросе выбирайте только нужное окно. Разрешите системную мышь и клавиатуру в настройках, чтобы нажимать и вводить текст.',
  pt: 'A captura de uma janela está disponível. Se solicitado, selecione apenas a janela indicada. Permita o mouse e o teclado do sistema nas Preferências para clicar e digitar.',
}

// Older drivers only report aggregate availability. Never infer a capture
// source from that bit, particularly on monitor-only Wayland portals.
const linuxSourceCopy = {
  en: ['Screen capture is available. The source type is unknown.', 'Visual captures the entire selected monitor, including other applications.'],
  zh: ['屏幕捕获服务可用，未报告支持的来源类型。', '视觉模式会捕获所选显示器的整个画面，包括其他应用。'],
  ja: ['画面キャプチャは利用できますが、対象の種類は不明です。', 'ビジュアルモードでは、他のアプリを含む選択したモニターの画面全体を撮影します。'],
  es: ['La captura de pantalla está disponible. Se desconoce el tipo de fuente.', 'El modo visual captura todo el monitor seleccionado, incluidas otras aplicaciones.'],
  fr: ['La capture d’écran est disponible. Le type de source est inconnu.', 'Le mode visuel capture tout l’écran sélectionné, y compris les autres applications.'],
  de: ['Bildschirmaufnahme verfügbar. Die Art der Quelle ist unbekannt.', 'Der visuelle Modus erfasst den gesamten ausgewählten Bildschirm einschließlich anderer Anwendungen.'],
  ru: ['Захват экрана доступен. Тип источника неизвестен.', 'Визуальный режим захватывает весь выбранный монитор, включая другие приложения.'],
  pt: ['A captura de tela está disponível. O tipo de fonte é desconhecido.', 'O modo visual captura o monitor selecionado inteiro, incluindo outros aplicativos.'],
}

const linuxPermissionsIntroCopy = {
  en: 'On Linux, computer use relies on desktop accessibility and screen-capture capabilities:',
  zh: '在 Linux 上，自动电脑操作依赖桌面提供的无障碍与屏幕捕获能力：',
  ja: 'Linux では、Computer Use はデスクトップのアクセシビリティと画面キャプチャの機能を利用します：',
  es: 'En Linux, el uso de la computadora depende de las capacidades de accesibilidad y captura de pantalla del escritorio:',
  fr: 'Sous Linux, l’utilisation de l’ordinateur repose sur les fonctionnalités d’accessibilité et de capture d’écran du bureau :',
  de: 'Unter Linux nutzt die Computernutzung die Bedienungshilfen und die Bildschirmaufnahme des Desktops:',
  ru: 'В Linux функция Computer Use использует «Универсальный доступ» и «Запись экрана» рабочего стола:',
  pt: 'No Linux, o uso do computador depende dos recursos de acessibilidade e gravação de tela da área de trabalho:',
}

function readCaptureCopy(localeDir) {
  const read = locale => {
    const file = join(localeDir, `${locale}.json`)
    const resource = JSON.parse(readFileSync(file, 'utf8'))
    const copy = resource.settings?.saveScreenCaptureAuthorization
    assert.equal(typeof copy?.title, 'string', `cua-linux: ${file}: missing setting title`)
    assert.equal(typeof copy?.description, 'string', `cua-linux: ${file}: missing setting description`)
    assert.ok(copy.title.trim().length > 0, `cua-linux: ${file}: empty setting title`)
    assert.ok(copy.description.trim().length > 0, `cua-linux: ${file}: empty setting description`)
    return { title: copy.title, body: copy.description }
  }
  return Object.fromEntries(languages.map(locale => [locale, read(locale)]))
}

function localeEntries(language, copies) {
  const [linuxReady, linuxMissing, linuxEnable, linuxScope] = linuxCopy[language]
  const [linuxCaptureAvailable, linuxMonitorCapture] = linuxSourceCopy[language]
  const copy = copies[language]
  const linuxPermissionsIntro = linuxPermissionsIntroCopy[language]
  assert.equal(typeof linuxPermissionsIntro, 'string', `cua-linux: missing ${language} Linux permission introduction`)
  return JSON.stringify({
    linuxReady, linuxMissing, linuxEnable, linuxScope, linuxCaptureAvailable, linuxMonitorCapture,
    linuxCapture: linuxCaptureCopy[language],
    linuxPermissionsIntro,
    saveCaptureAuthorizationTitle: copy.title,
    saveCaptureAuthorizationBody: copy.body,
  }).slice(1, -1)
}

// Linux has no system permission dialog to open: AT-SPI is enabled in the
// desktop session and Portal capture prompts on demand. Present one status
// card with a retry action rather than the macOS permission rows.
const linuxStatus = `function LinuxStatus({system,error,busy,refresh,t}) {
  const ready = error === null && system.accessibility;
  const detailed = typeof system.windowCapture === "boolean" && typeof system.monitorCapture === "boolean";
  const windowCapture = detailed && system.windowCapture === true;
  const monitorCapture = detailed && system.monitorCapture === true;
  return (0,react_jsx_runtime.jsxs)("div", {className:PermissionPanel_module_css_default.permission, children:[
    (0,react_jsx_runtime.jsxs)("div", {role:"status", children:[
      (0,react_jsx_runtime.jsx)("strong", {children:error !== null ? t("unknown") : t(ready ? "linuxReady" : "linuxMissing")}),
      !ready && (0,react_jsx_runtime.jsx)("p", {children:t("linuxEnable")}),
      ready && windowCapture && (0,react_jsx_runtime.jsx)("p", {children:t("linuxCapture")}),
      error === null && monitorCapture && (0,react_jsx_runtime.jsx)("p", {children:t("linuxMonitorCapture")}),
      ready && !windowCapture && !monitorCapture && (0,react_jsx_runtime.jsx)("p", {children:t(!detailed && system.screenRecording ? "linuxCaptureAvailable" : "linuxScope")})
    ]}),
    !ready && error === null && (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button, {
      size:"sm", variant:"outline", disabled:busy, onClick:refresh, children:t("retry")
    })
  ]});
}
`

// The provider's positive setting is stored in its own cua-linux config
// namespace, unlike the shared ui-cua blocked flags. This component follows
// the shared permission panel's existing preference row layout and write
// feedback, including the localized settingFailed message.
const saveCaptureSetting = `function SaveCaptureAuthorizationSetting({t,useCuaSaveCaptureAuthorizationPreference,setSaveScreenCaptureAuthorization}) {
  const form = useCuaSaveCaptureAuthorizationPreference(value => value);
  const {saving,error,save} = usePreferenceWrite(setSaveScreenCaptureAuthorization,t);
  const saveEnabled = (0,react.useCallback)(enabled => { save(enabled) }, [save]);
  const descriptionId = (0,react.useId)();
  if (form.status !== "ready" || form.value === undefined) return null;
  return (0,react_jsx_runtime.jsxs)("div", {children:[
    (0,react_jsx_runtime.jsxs)("div", {className:PermissionPanel_module_css_default.permission, children:[
      (0,react_jsx_runtime.jsxs)("div", {children:[
        (0,react_jsx_runtime.jsx)("strong", {children:t("saveCaptureAuthorizationTitle")}),
        (0,react_jsx_runtime.jsx)("p", {id:descriptionId, children:t("saveCaptureAuthorizationBody")})
      ]}),
      (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Switch, {
        checked:form.value.saveScreenCaptureAuthorization === true,
        label:t("saveCaptureAuthorizationTitle"),
        describedBy:descriptionId,
        disabled:!form.writable || saving,
        onChange:saveEnabled
      })
    ]}),
    error !== null && (0,react_jsx_runtime.jsx)("div", {className:PermissionPanel_module_css_default.notice, role:"alert", children:
      (0,react_jsx_runtime.jsx)("span", {className:PermissionPanel_module_css_default.error, children:t("settingFailed",{message:error})})
    })
  ]});
}
`

function panel(source, copies) {
  for (const language of languages) {
    const anchor = `const ${language}={computerUse:`
    const entries = localeEntries(language, copies)
    source = replace(source, anchor, `const ${language}={${entries},computerUse:`, 'client.js')
  }
  source = replace(source,
    'children:t(`permissionsIntro`)}',
    'children:t(observed?.platform===`linux`?`linuxPermissionsIntro`:`permissionsIntro`)}',
    'client.js')
  source = replace(source, 'function systemReady(system){switch(system.platform){',
    `${linuxStatus}function systemReady(system){switch(system.platform){case\`linux\`:return system.accessibility;`, 'client.js')
  source = replace(source, 'mac===null?(0,react_jsx_runtime.jsx)(UnknownStatus,{loading,t}):',
    'observed?.platform===`linux`?(0,react_jsx_runtime.jsx)(LinuxStatus,{system:observed,error:state.system.error,busy,refresh,t}):mac===null?(0,react_jsx_runtime.jsx)(UnknownStatus,{loading,t}):',
    'client.js')
  source = replace(source,
    'state.error!==null?`setupQueryFailed`:state.value?.platform!==`windows`?`setupBody`:',
    'state.error!==null?`setupQueryFailed`:state.value?.platform===`linux`?`linuxEnable`:state.value?.platform!==`windows`?`setupBody`:',
    'client.js')
  const inputForm = 'const inputForm=ctx.configForms.get(`ui-cua`);'
  source = replace(source, inputForm,
    `${inputForm}const captureForm=ctx.configForms.get(\`cua-linux\`);`, 'client.js')
  source = replace(source, 'hooks:{...face.hooks,cuaInputPreference:inputForm}',
    'hooks:{...face.hooks,cuaInputPreference:inputForm,cuaSaveCaptureAuthorizationPreference:captureForm}', 'client.js')
  source = replace(source, 'setAnimationsBlocked:blocked=>inputForm.set(`blockAnimations`,blocked)};',
    'setAnimationsBlocked:blocked=>inputForm.set(`blockAnimations`,blocked),setSaveScreenCaptureAuthorization:enabled=>captureForm.set(`saveScreenCaptureAuthorization`,enabled)};',
    'client.js')
  source = replace(source, 'function PreferencesSection(props){', `${saveCaptureSetting}function PreferencesSection(props){`, 'client.js')
  source = replace(source,
    'const showAnimations=featureShown(state.animationsAvailable);if(!showPreview&&!showAnimations&&!systemInputShown(state))return null;',
    'const showAnimations=featureShown(state.animationsAvailable);const captureForm=props.useCuaSaveCaptureAuthorizationPreference(value=>value);const showCapture=captureForm.status===`ready`&&captureForm.value!==void 0;if(!showPreview&&!showAnimations&&!systemInputShown(state)&&!showCapture)return null;',
    'client.js')
  return replace(source,
    '(0,react_jsx_runtime.jsx)(SystemInputSetting,{...props})]})]})}',
    '(0,react_jsx_runtime.jsx)(SystemInputSetting,{...props}),(0,react_jsx_runtime.jsx)(SaveCaptureAuthorizationSetting,{...props})]})]})}',
    'client.js')
}

/**
 * Patch a fresh, writable shared CUA provider in place.
 * @param {string} providerDir absolute path to the installed @deepseek-ai/dsh-cua package
 * @param {string} localeDir absolute path to the Linux provider's exported locale resources
 */
export function applyCuaLinuxUi(providerDir, localeDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.ok(manifest.version.startsWith('0.4.1-'), `cua-linux: review Linux preference UI compatibility for ${manifest.version}`)
  const copies = readCaptureCopy(localeDir)
  const clientPath = join(providerDir, 'lib', 'client.js')
  assert.ok(existsSync(clientPath), `cua-linux: shared CUA client is missing at ${clientPath}`)
  const before = readFileSync(clientPath, 'utf8')
  if (before.includes('function SaveCaptureAuthorizationSetting(') && before.includes('function LinuxStatus(')) {
    assertCuaLinuxUi(providerDir, localeDir)
    return
  }
  const after = panel(before, copies)
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: after })
  writeFileSync(clientPath, after)
  assertCuaLinuxUi(providerDir, localeDir)
}

/** Fail loudly unless the shared client carries the provider-owned preference row. */
export function assertCuaLinuxUi(providerDir, localeDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.ok(manifest.version.startsWith('0.4.1-'), `cua-linux: review Linux preference UI compatibility for ${manifest.version}`)
  const copies = readCaptureCopy(localeDir)
  const client = readFileSync(join(providerDir, 'lib', 'client.js'), 'utf8')
  assert.ok(client.includes(linuxStatus) && client.includes('case`linux`:return system.accessibility;'),
    'cua-linux: shared CUA client is missing the Linux permission status UI')
  assert.ok(client.includes('observed?.platform===`linux`?(0,react_jsx_runtime.jsx)(LinuxStatus,{system:observed,error:state.system.error,busy,refresh,t})'),
    'cua-linux: shared CUA permission panel does not handle Linux')
  assert.ok(client.includes('state.value?.platform===`linux`?`linuxEnable`:'),
    'cua-linux: shared CUA setup dialog does not explain Linux accessibility')
  assert.ok(client.includes('children:t(observed?.platform===`linux`?`linuxPermissionsIntro`:`permissionsIntro`)}'),
    'cua-linux: shared CUA client does not select the Linux-specific permissions introduction')
  assert.ok(client.includes('permissionsIntro:`自动电脑操作需要以下两项系统权限才能运行：`'),
    'cua-linux: shared CUA client changed the non-Linux Chinese permissions introduction')
  assert.ok(client.includes('function SaveCaptureAuthorizationSetting('), 'cua-linux: shared CUA client is missing the screen-capture authorization preference')
  assert.ok(client.includes('const captureForm=ctx.configForms.get(`cua-linux`);'), 'cua-linux: shared CUA client does not bind the cua-linux config form')
  assert.ok(client.includes('setSaveScreenCaptureAuthorization:enabled=>captureForm.set(`saveScreenCaptureAuthorization`,enabled)'), 'cua-linux: shared CUA client does not write the cua-linux screen-capture preference')
  assert.ok(client.includes('cuaSaveCaptureAuthorizationPreference:captureForm'), 'cua-linux: shared CUA client does not mount the screen-capture authorization preference')
  assert.ok(client.includes('(0,react_jsx_runtime.jsx)(SaveCaptureAuthorizationSetting,{...props})'), 'cua-linux: shared CUA preferences do not render the screen-capture authorization preference')
  for (const language of languages) {
    const anchor = `const ${language}={${localeEntries(language, copies)},computerUse:`
    assert.ok(client.includes(anchor), `cua-linux: shared CUA client does not use the provider's ${language} locale copy`)
  }
}

if (process.argv[1] !== undefined && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [providerDir, localeDir] = process.argv.slice(2)
  if (providerDir === undefined || localeDir === undefined) throw new Error('usage: cua-linux-ui-patch.mjs <provider-dir> <locale-dir>')
  applyCuaLinuxUi(providerDir, localeDir)
  console.log(`cua-linux: patched ${providerName} to render the cua-linux screen-capture preference`)
}
