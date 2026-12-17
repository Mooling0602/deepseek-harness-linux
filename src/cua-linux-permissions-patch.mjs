// Linux's native driver reports AT-SPI and portal availability, not macOS TCC
// grants. Teach the installed rc.3 shared CUA provider to validate that result,
// render its Linux status card and expose the Linux provider's own opt-in
// saveScreenCaptureAuthorization preference using the provider's exported locale
// copy. Only the system permission observation and preference UI are extended:
// application grants, action input schemas and the native protocol stay
// unchanged.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const providerName = '@deepseek-ai/dsh-cua'
const providerVersion = '0.3.0-rc.3'

function replace(source, anchor, value, file, expected = 1) {
  const parts = source.split(anchor)
  if (parts.length !== expected + 1) {
    throw new Error(`cua-linux: ${file}: expected ${expected} occurrences of ${JSON.stringify(anchor)}, found ${parts.length - 1}`)
  }
  return parts.join(value)
}

const linuxZod = `z.object({
  'platform': z.literal("linux"),
  'accessibility': z.boolean(),
  'screenRecording': z.boolean(),
  'helper': z.object({
    'name': z.literal("AT-SPI"),
  }),
})`

const linuxJSON = JSON.stringify({
  type: 'object',
  properties: {
    platform: { type: 'string', const: 'linux' },
    accessibility: { type: 'boolean' },
    screenRecording: { type: 'boolean' },
    helper: {
      type: 'object',
      properties: { name: { type: 'string', const: 'AT-SPI' } },
      required: ['name'],
      additionalProperties: true,
    },
  },
  required: ['platform', 'accessibility', 'screenRecording', 'helper'],
  additionalProperties: true,
})

const linuxZodBundled = 'zod.z.object({"platform":zod.z.literal(`linux`),"accessibility":zod.z.boolean(),"screenRecording":zod.z.boolean(),"helper":zod.z.object({"name":zod.z.literal(`AT-SPI`)})})'
const linuxJSONBundled = '{"type":`object`,"properties":{"platform":{"type":`string`,"const":`linux`},"accessibility":{"type":`boolean`},"screenRecording":{"type":`boolean`},"helper":{"type":`object`,"properties":{"name":{"type":`string`,"const":`AT-SPI`}},"required":["name"],"additionalProperties":true}},"required":["platform","accessibility","screenRecording","helper"],"additionalProperties":true}'

// Both systemStatus and requestPermission carry this result in the generated
// codecs and JSON descriptors. Apply the same extension to every copy.
function remote(source, bundled, file) {
  const unionPrefix = bundled ? 'zod.z.union([' : 'z.union(['
  const darwinZod = bundled
    ? 'zod.z.object({"platform":zod.z.literal(`darwin`),'
    : `z.object({\n  'platform': z.literal("darwin"),`
  const linux = bundled ? linuxZodBundled : linuxZod
  source = replace(source, unionPrefix + darwinZod,
    `${unionPrefix}${linux},${darwinZod}`, file, 2)

  const jsonPrefix = bundled ? 'jsonSchema:{"oneOf":[' : 'jsonSchema: {"oneOf":['
  const darwinJSON = bundled
    ? '{"type":`object`,"properties":{"platform":{"type":`string`,"const":`darwin`}'
    : '{"type":"object","properties":{"platform":{"type":"string","const":"darwin"}'
  const linuxDescriptor = bundled ? linuxJSONBundled : linuxJSON
  return replace(source, jsonPrefix + darwinJSON,
    `${jsonPrefix}${linuxDescriptor},${darwinJSON}`, file, 2)
}

// Reuse the rc.2 Linux status copy; rc.3 keeps the same panel semantics but
// renders through its newer minified component layout.
const translations = {
  en: ['AT-SPI is available', 'AT-SPI is unavailable', 'Enable accessibility in your Linux desktop session, then retry.', 'Only accessible controls in approved apps are supported. Window capture is unavailable.'],
  zh: ['AT-SPI 无障碍服务可用', 'AT-SPI 无障碍服务不可用', '请在当前 Linux 桌面会话中启用无障碍服务，然后重试。', '仅支持已授权应用通过无障碍接口提供的控件，暂不支持窗口截图。'],
  ja: ['AT-SPI が利用可能です', 'AT-SPI が利用できません', 'Linux デスクトップでアクセシビリティを有効にしてから再試行してください。', '許可したアプリのアクセシブルな要素のみ操作できます。ウィンドウの撮影はできません。'],
  es: ['AT-SPI disponible', 'AT-SPI no disponible', 'Activa la accesibilidad en el escritorio Linux y vuelve a intentarlo.', 'Solo se admiten controles accesibles de aplicaciones autorizadas. No se pueden capturar ventanas.'],
  fr: ['AT-SPI disponible', 'AT-SPI indisponible', 'Activez l’accessibilité sur votre bureau Linux et réessayez.', 'Seuls les contrôles accessibles des applications autorisées sont pris en charge. La capture de fenêtres est indisponible.'],
  de: ['AT-SPI verfügbar', 'AT-SPI nicht verfügbar', 'Aktiviere die Barrierefreiheit auf deinem Linux-Desktop und versuche es erneut.', 'Nur zugängliche Bedienelemente autorisierter Apps werden unterstützt. Fensteraufnahmen sind nicht verfügbar.'],
  ru: ['AT-SPI доступен', 'AT-SPI недоступен', 'Включите специальные возможности рабочего стола Linux и попробуйте ещё раз.', 'Поддерживаются только доступные элементы управления разрешённых приложений. Снимки окон недоступны.'],
  pt: ['AT-SPI disponível', 'AT-SPI indisponível', 'Ative a acessibilidade no ambiente Linux e tente novamente.', 'Somente controles acessíveis de aplicativos autorizados são compatíveis. Não é possível capturar janelas.'],
}

const capture = {
  en: 'Single-window capture is available. If prompted, select only the requested window. Allow the system mouse and keyboard in Preferences to click and type.',
  zh: '支持单窗口截图。如出现系统选择器，请只选择所请求的窗口。需要在偏好设置中允许使用系统鼠标和键盘，才能点击和输入。',
  ja: '単一ウィンドウの撮影が可能です。選択画面が出たら対象のウィンドウだけを選んでください。クリックと入力には環境設定でシステムのマウスとキーボードを許可してください。',
  es: 'La captura de una ventana está disponible. Si se solicita, elige solo la ventana indicada. Permite el ratón y el teclado del sistema en Preferencias para hacer clic y escribir.',
  fr: 'La capture d’une fenêtre est disponible. Si demandé, sélectionnez uniquement la fenêtre indiquée. Autorisez la souris et le clavier du système dans les préférences pour cliquer et saisir.',
  de: 'Einzelfensteraufnahme verfügbar. Wähle bei Nachfrage nur das angeforderte Fenster. Erlaube Systemmaus und -tastatur in den Einstellungen, um zu klicken und zu tippen.',
  ru: 'Доступен снимок одного окна. При запросе выбирайте только нужное окно. Разрешите системную мышь и клавиатуру в настройках, чтобы нажимать и вводить текст.',
  pt: 'A captura de uma janela está disponível. Se solicitado, selecione apenas a janela indicada. Permita o mouse e o teclado do sistema nas Preferências para clicar e digitar.',
}

// The Linux provider owns this opt-in. Its positive setting is stored in the
// provider's own config namespace, unlike the shared ui-cua blocked flags.
// Its title and description come from the provider's exported locale resources;
// other client locales fall back to English, matching the plugin's coverage.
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
  return { en: read('en'), zh: read('zh') }
}

function captureForLanguage(copies, language) {
  return language === 'zh' ? copies.zh : copies.en
}

function localeEntries(language, copies) {
  const [linuxReady, linuxMissing, linuxEnable, linuxScope] = translations[language]
  const copy = captureForLanguage(copies, language)
  return JSON.stringify({
    linuxReady, linuxMissing, linuxEnable, linuxScope, linuxCapture: capture[language],
    saveCaptureAuthorizationTitle: copy.title,
    saveCaptureAuthorizationBody: copy.body,
  }).slice(1, -1)
}

const linuxStatus = `function LinuxStatus({system,error,busy,refresh,t}) {
  const {jsx,jsxs} = react_jsx_runtime;
  const ready = error === null && system.accessibility;
  return jsxs("div", {className:PermissionPanel_module_css_default.permission, children:[
    jsxs("div", {role:"status", children:[
      jsx("strong", {children:error !== null ? t("unknown") : t(ready ? "linuxReady" : "linuxMissing")}),
      jsx("p", {children:t(!ready ? "linuxEnable" : system.screenRecording ? "linuxCapture" : "linuxScope")})
    ]}),
    !ready && error === null && jsx(_deepseek_ai_dsh_client_ui_primitives_client.Button,
      {size:"sm", variant:"outline", disabled:busy, onClick:refresh, children:t("retry")})
  ]});
}
`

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

function panel(source, captureCopies) {
  for (const lang of Object.keys(translations)) {
    const anchor = `const ${lang}={computerUse:`
    const entries = localeEntries(lang, captureCopies)
    source = replace(source, anchor, `const ${lang}={${entries},computerUse:`, 'client.js')
  }
  const inputForm = 'const inputForm=ctx.configForms.get(`ui-cua`);'
  source = replace(source, inputForm,
    `${inputForm}const captureForm=ctx.configForms.get(\`cua-linux\`);`, 'client.js')
  source = replace(source, 'hooks:{...face.hooks,cuaInputPreference:inputForm}',
    'hooks:{...face.hooks,cuaInputPreference:inputForm,cuaSaveCaptureAuthorizationPreference:captureForm}', 'client.js')
  source = replace(source, 'setAnimationsBlocked:blocked=>inputForm.set(`blockAnimations`,blocked)};',
    'setAnimationsBlocked:blocked=>inputForm.set(`blockAnimations`,blocked),setSaveScreenCaptureAuthorization:enabled=>captureForm.set(`saveScreenCaptureAuthorization`,enabled)};',
    'client.js')
  source = replace(source, 'function systemReady(system){switch(system.platform){',
    `${linuxStatus}function systemReady(system){switch(system.platform){case\`linux\`:return system.accessibility;`, 'client.js')
  source = replace(source, 'mac===null?(0,react_jsx_runtime.jsx)(UnknownStatus,{loading,t}):',
    'observed?.platform===`linux`?(0,react_jsx_runtime.jsx)(LinuxStatus,{system:observed,error:state.system.error,busy,refresh,t}):mac===null?(0,react_jsx_runtime.jsx)(UnknownStatus,{loading,t}):',
    'client.js')
  source = replace(source, 'function PreferencesSection(props){', `${saveCaptureSetting}function PreferencesSection(props){`, 'client.js')
  source = replace(source,
    'const showAnimations=featureShown(state.animationsAvailable);if(!showPreview&&!showAnimations&&!systemInputShown(state))return null;',
    'const showAnimations=featureShown(state.animationsAvailable);const captureForm=props.useCuaSaveCaptureAuthorizationPreference(value=>value);const showCapture=captureForm.status===`ready`&&captureForm.value!==void 0;if(!showPreview&&!showAnimations&&!systemInputShown(state)&&!showCapture)return null;',
    'client.js')
  source = replace(source,
    '(0,react_jsx_runtime.jsx)(SystemInputSetting,{...props})]})]})}',
    '(0,react_jsx_runtime.jsx)(SystemInputSetting,{...props}),(0,react_jsx_runtime.jsx)(SaveCaptureAuthorizationSetting,{...props})]})]})}',
    'client.js')
  source = replace(source, 'state.error!==null?`setupQueryFailed`:state.value?.platform!==`windows`?`setupBody`:',
    'state.error!==null?`setupQueryFailed`:state.value?.platform===`linux`?`linuxEnable`:state.value?.platform!==`windows`?`setupBody`:',
    'client.js')
  return replace(source,
    'permissionsIntro:`自动电脑操作需要以下两项系统权限才能运行：`',
    'permissionsIntro:`自动电脑操作需要以下系统权限才能运行：`',
    'client.js')
}

/**
 * Patch a fresh, writable rc.3 shared CUA provider in place.
 * @param {string} providerDir absolute path to the copied @deepseek-ai/dsh-cua package
 * @param {string} localeDir absolute path to the Linux provider's exported locale resources
 */
export function applyCuaLinuxPermissions(providerDir, localeDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.equal(manifest.version, providerVersion, `cua-linux: review Linux permission compatibility for ${manifest.version}`)
  const captureCopies = readCaptureCopy(localeDir)

  const outputs = new Map()
  function edit(file, transform) {
    const path = join(providerDir, 'lib', file)
    const input = outputs.get(path) ?? readFileSync(path, 'utf8')
    outputs.set(path, transform(input))
  }

  // RC.3 omits TypeScript declarations from the production runtime while the
  // full source copy used by Nix keeps them. Declarations are not loaded at
  // runtime, so patch them only when the assembled package includes them.
  const declaration = join(providerDir, 'lib', 'types', 'access-types.d.ts')

  edit('index.js', source => {
    const anchor = 'const systemPermissions = z.discriminatedUnion("platform", [z.object({\n\tplatform: z.literal("darwin"),'
    const linux = 'const systemPermissions = z.discriminatedUnion("platform", [z.object({\n\tplatform: z.literal("linux"),\n\taccessibility: z.boolean(),\n\tscreenRecording: z.boolean(),\n\thelper: z.object({ name: z.literal("AT-SPI") })\n}), z.object({\n\tplatform: z.literal("darwin"),'
    return replace(source, anchor, linux, 'index.js')
  })
  edit('typert.host.js', source => {
    source = remote(source, false, 'typert.host.js')
    const anchor = '"declaration": "export type CuaSystemPermissionState = '
    const linux = "{ platform: 'linux'; accessibility: boolean; screenRecording: boolean; helper: { name: 'AT-SPI' }; } | "
    return replace(source, anchor, anchor + linux, 'typert.host.js')
  })
  edit('typert.remote-client.js', source => remote(source, false, 'typert.remote-client.js'))
  edit('client.js', source => panel(remote(source, true, 'client.js'), captureCopies))
  if (existsSync(declaration)) {
    edit('types/access-types.d.ts', source => {
      const anchor = "export type CuaSystemPermissionState = {\n    platform: 'darwin';"
      const linux = "export type CuaSystemPermissionState = {\n    platform: 'linux';\n    accessibility: boolean;\n    screenRecording: boolean;\n    helper: {\n        name: 'AT-SPI';\n    };\n} | {\n    platform: 'darwin';"
      return replace(source, anchor, linux, 'types/access-types.d.ts')
    })
  }

  for (const [path, output] of outputs) {
    if (path.endsWith('.js')) {
      execFileSync(process.execPath, ['--input-type=module', '--check'], { input: output })
    }
  }
  for (const [path, output] of outputs) writeFileSync(path, output)
  assertCuaLinuxPermissions(providerDir, localeDir)
}

/** Fail loudly unless the shared provider carries every Linux permission patch. */
export function assertCuaLinuxPermissions(providerDir, localeDir) {
  const manifest = JSON.parse(readFileSync(join(providerDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, providerName, 'cua-linux: unexpected shared CUA provider')
  assert.equal(manifest.version, providerVersion, `cua-linux: review Linux permission compatibility for ${manifest.version}`)
  const captureCopies = readCaptureCopy(localeDir)
  const read = file => readFileSync(join(providerDir, 'lib', file), 'utf8')
  assert.ok(read('index.js').includes('platform: z.literal("linux")'), 'cua-linux: shared CUA provider is missing the Linux host permission variant')
  assert.ok(read('typert.host.js').includes('platform: \'linux\'') && read('typert.host.js').includes('"const":"linux"'), 'cua-linux: shared CUA host protocol does not accept Linux permission results')
  assert.ok(read('typert.remote-client.js').includes("'platform': z.literal(\"linux\")") && read('typert.remote-client.js').includes('"const":"linux"'), 'cua-linux: shared CUA remote client does not accept Linux permission results')
  const client = read('client.js')
  assert.ok(client.includes('function LinuxStatus(') && client.includes('case`linux`:return system.accessibility;'), 'cua-linux: shared CUA client is missing the Linux permission status UI')
  assert.ok(client.includes('observed?.platform===`linux`?') && client.includes('state.value?.platform===`linux`?`linuxEnable`'), 'cua-linux: shared CUA client permission panel does not handle Linux')
  assert.ok(client.includes('function SaveCaptureAuthorizationSetting(') && client.includes('setSaveScreenCaptureAuthorization:enabled=>captureForm.set(`saveScreenCaptureAuthorization`,enabled)'), 'cua-linux: shared CUA client is missing the screen-capture authorization preference')
  assert.ok(client.includes('cuaSaveCaptureAuthorizationPreference:captureForm'), 'cua-linux: shared CUA client does not mount the Linux screen-capture authorization preference')
  for (const language of Object.keys(translations)) {
    const anchor = `const ${language}={${localeEntries(language, captureCopies)},computerUse:`
    assert.ok(client.includes(anchor), `cua-linux: shared CUA client does not use the provider's ${language} capture preference copy`)
  }
  assert.ok(client.includes('permissionsIntro:`自动电脑操作需要以下系统权限才能运行：`') && !client.includes('permissionsIntro:`自动电脑操作需要以下两项系统权限才能运行：`'),
    'cua-linux: shared CUA client still describes two system permissions instead of Linux system permissions')
  assert.ok(client.includes('"const":`linux`') && client.includes('"const":`darwin`'), 'cua-linux: bundled CUA client is missing the Linux permission descriptor')
  if (existsSync(join(providerDir, 'lib', 'types', 'access-types.d.ts'))) {
    assert.ok(read('types/access-types.d.ts').includes("platform: 'linux'"), 'cua-linux: shared CUA permission types do not include Linux')
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [providerDir, localeDir] = process.argv.slice(2)
  if (providerDir === undefined || localeDir === undefined) throw new Error('usage: cua-linux-permissions-patch.mjs <provider-dir> <locale-dir>')
  applyCuaLinuxPermissions(providerDir, localeDir)
  console.log(`cua-linux: patched ${providerName} ${providerVersion} for Linux system permissions`)
}
