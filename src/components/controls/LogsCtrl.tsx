import { can } from '@/assembly/backend'
import { initLogs, isPaused, logLevel, logs, supportedLogLevels } from '@/assembly/logs'
import { useCtrlsBar } from '@/composables/use-ctrls-bar'
import { useTooltip } from '@/composables/use-tooltip'
import { LIST_DISPLAY_STYLE, LOG_LEVEL, SEARCH_HISTORY_LIMIT } from '@/constant'
import { logFilter, logFilterEnabled, logFilterRegex, logTypeFilter } from '@/store/logs'
import { logDisplayStyle, logRetentionLimit, logSearchHistory } from '@/store/settings'
import {
  ArrowDownTrayIcon,
  LinkIcon,
  LinkSlashIcon,
  PauseIcon,
  PlayIcon,
  QuestionMarkCircleIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import dayjs from 'dayjs'
import { computed, defineComponent, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CtrlsBar from '../common/CtrlsBar.vue'
import DialogWrapper from '../common/DialogWrapper.vue'
import SelectInput from '../common/SelectInput.vue'
import TextInput from '../common/TextInput.vue'

export default defineComponent({
  setup() {
    const { t } = useI18n()
    const settingsModel = ref(false)
    const { isLargeCtrlsBar } = useCtrlsBar()
    const { showTip, updateTip } = useTooltip()

    const logLevels = supportedLogLevels

    const logFilterOptions = computed(() => {
      const types: string[] = []
      const levels: string[] = []
      const validLevels = logLevels.value

      const STATUS_KEYWORDS = [
        // 连接结果类
        '=> reject',
        'rejected',
        'failed',
        'timeout',
        'aborted',
        'refused',
        'inbound connection from',
        'inbound connection to',
        'outbound connection to ',
        // DNS 动作类
        'dns: match',
        'dns: exchange',
        'dns: refreshed',
        'dns: optimistic',
        'dns: lookup',
        'dns: cached',
        'disable-cache',
        'dns: exchanged CNAME',
        'dns: exchanged HTTPS',
        'dns: exchanged A',
        'dns: exchanged AAAA',
        'domain:',
        // 路由匹配类
        'router: match',
        'router: pre-match',
        'router: dropped',
        'router: connection',
        'router: sniffed',
      ]

  // 清洗动态前缀，提取相对稳定的类型名
  const normalizeType = (rawPayload: string): string => {
    let text = rawPayload.trim()
  // 1. 剥离 gRPC 等级 + PID 前缀，如 "DEBUG[2441] "、"INFO[2441] "
    text = text.replace(/^[A-Z]+\[\d+\]\s*/, '')
  // 2. 剥离连接上下文前缀，如 "[1274584672 1m0s] "、"[2642039653 30.10s] "、"[1130837782 0ms] "
  text = text.replace(/^\[\d+\s+[^\]]+\]\s*/, '')

  // 3. 提取冒号前的类型前缀
    const colonIdx = text.indexOf(':')
    if (colonIdx !== -1 && colonIdx < 48) {
      let prefix = text.slice(0, colonIdx)
      // 去掉具体实例/标签名，如 "inbound/direct[dns-in]" -> "inbound/direct"
    prefix = prefix.replace(/\[[^\]]+\]$/, '').trim()
      if (!prefix) return ''
      return `${prefix}:`
    }
    const spaceIdx = text.indexOf(' ')
    if (spaceIdx !== -1 && spaceIdx < 32) {
      return text.slice(0, spaceIdx)
    }
    return ''
  }
  const pushCleanType = (candidate: string) => {
  if (!candidate || candidate.length > 48) return
  // 兜底拦截带时长（如 0ms、30.10s、1m0s、4m0s）或中括号上下文的残留选项
  if (/\[[^\]]*(?:\d+(?:\.\d+)?(?:ms|s)|\d+\s+\d+m)[^\]]*\]/i.test(candidate)) return
    if (!types.includes(candidate)) {
      types.push(candidate)
  }
      }
      if (can('logTypeFilter')) {
        for (const log of logs.value) {
      const type = normalizeType(log.visiblePayload)

      pushCleanType(type)

          for (const keyword of STATUS_KEYWORDS) {
        if (log.visiblePayload.includes(keyword)) {
          pushCleanType(keyword)
            }
          }

          if (validLevels.includes(log.type as LOG_LEVEL) && !levels.includes(log.type)) {
            levels.push(log.type)
          }
        }
      } else {
        for (const log of logs.value) {
          const { visiblePayload } = log
          const index = visiblePayload.indexOf(' ')
          const type = index === -1 ? visiblePayload : visiblePayload.slice(0, index)

      pushCleanType(type)

          for (const keyword of STATUS_KEYWORDS) {
        if (log.visiblePayload.includes(keyword)) {
          pushCleanType(keyword)
            }
          }

          if (validLevels.includes(log.type as LOG_LEVEL) && !levels.includes(log.type)) {
            levels.push(log.type)
          }
        }
      }

      return {
        levels: levels.sort((a, b) => {
          const aIdx = validLevels.indexOf(a as LOG_LEVEL)
          const bIdx = validLevels.indexOf(b as LOG_LEVEL)
          return aIdx - bIdx
        }),
        types: types.sort(),
      }
    })

    const downloadAllLogs = () => {
      const blob = new Blob(
        [
          logs.value
            .map((log) =>
              [
                log.seq.toString().padEnd(5, ' '),
                log.time,
                log.type.padEnd(7, ' '),
                log.payload,
              ].join('\t'),
            )
            .join('\n'),
        ],
        {
          type: 'text/plain',
        },
      )
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = dayjs().format('YYYY-MM-DD HH-mm-ss') + '.log'
      a.click()
      URL.revokeObjectURL(url)
    }

    return () => {
      const levelSelect = (
        <SelectInput
          class={['select select-sm min-w-30']}
          modelValue={logLevel.value}
          onUpdate:modelValue={(value) => (logLevel.value = value as string)}
          onChange={initLogs}
          options={logLevels.value.map((value) => ({ value, label: value }))}
        />
      )
      const searchInput = (
        <TextInput
          v-model={logFilter.value}
          class="join-item min-w-0 flex-1"
          placeholder={`${t('search')} | Regex`}
          clearable={true}
          menus={logSearchHistory.value}
          menusDeleteable={true}
          menuHistoryLimit={SEARCH_HISTORY_LIMIT}
          onUpdate:menus={(val) => (logSearchHistory.value = val)}
        />
      )

      const logTypeSelect = (
        <SelectInput
          class={[
            'join-item select select-sm',
            isLargeCtrlsBar.value ? 'w-36' : 'w-24 max-w-40 flex-1',
          ]}
          modelValue={logTypeFilter.value}
          onUpdate:modelValue={(value) => (logTypeFilter.value = value as string)}
          options={[
            { value: '', label: t('all') },
            ...logFilterOptions.value.levels.map((value) => ({
              value,
              label: value,
              group: t('logLevel'),
            })),
            ...logFilterOptions.value.types.map((value) => ({
              value,
              label: value,
              group: t('logType'),
            })),
          ]}
        />
      )

      const settingsModal = (
        <>
          <button
            class={'btn btn-circle btn-sm'}
            onClick={() => (settingsModel.value = true)}
          >
            <WrenchScrewdriverIcon class="h-4 w-4" />
          </button>
          <DialogWrapper
            v-model={settingsModel.value}
            title={t('logSettings')}
          >
            <div class="flex flex-col gap-3 text-sm">
              <div class="settings-grid">
                <div class="setting-item">
                  <div class="setting-item-label">{t('logStyle')}</div>
                  <SelectInput
                    class="select select-sm min-w-24"
                    modelValue={logDisplayStyle.value}
                    onUpdate:modelValue={(value) =>
                      (logDisplayStyle.value = value as LIST_DISPLAY_STYLE)
                    }
                    options={Object.values(LIST_DISPLAY_STYLE).map((value) => ({
                      value,
                      label: t(value),
                    }))}
                  />
                </div>
                <div class="setting-item">
                  <div class="setting-item-label">{t('logRetentionLimit')}</div>
                  <input
                    class="input input-sm w-20"
                    type="number"
                    max="9999"
                    v-model={logRetentionLimit.value}
                  />
                </div>
                <div class="setting-item">
                  <div class="setting-item-label shrink-0!">{t('hideLogRegex')}</div>
                  <TextInput
                    class="w-32 max-w-64 flex-1"
                    v-model={logFilterRegex.value}
                  />
                </div>
                <div class="setting-item">
                  <div class="setting-item-label flex items-center gap-2">
                    <span>{t('hideLog')}</span>
                    <div
                      onMouseenter={(e) =>
                        showTip(e, t('hideLogTip'), {
                          appendTo: 'parent',
                        })
                      }
                    >
                      <QuestionMarkCircleIcon class="h-4 w-4" />
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    class="toggle"
                    v-model={logFilterEnabled.value}
                  />
                </div>
              </div>
            </div>
          </DialogWrapper>
        </>
      )

      const buttons = (
        <div class="flex items-center gap-2">
          {settingsModal}
          <button
            class="btn btn-circle btn-sm"
            onClick={downloadAllLogs}
          >
            <ArrowDownTrayIcon class="h-4 w-4" />
          </button>
          <button
            class="btn btn-circle btn-sm"
            onClick={() => {
              logFilterEnabled.value = !logFilterEnabled.value
              updateTip(logFilterEnabled.value ? t('showLog') : t('hideLog'))
            }}
            onMouseenter={(e) =>
              showTip(e, logFilterEnabled.value ? t('showLog') : t('hideLog'), {
                appendTo: 'parent',
              })
            }
          >
            {logFilterEnabled.value ? (
              <LinkSlashIcon class="h-4 w-4" />
            ) : (
              <LinkIcon class="h-4 w-4" />
            )}
          </button>
          <button
            class="btn btn-circle btn-sm"
            onClick={() => (isPaused.value = !isPaused.value)}
          >
            {isPaused.value ? <PlayIcon class="h-4 w-4" /> : <PauseIcon class="h-4 w-4" />}
          </button>
          <button
            class="btn btn-circle btn-sm"
            onClick={() => (logs.value = [])}
          >
            <XMarkIcon class="h-4 w-4" />
          </button>
        </div>
      )

      const content = !isLargeCtrlsBar.value ? (
        <div class="flex flex-col gap-2 p-2">
          <div class="flex w-full justify-between gap-2">
            <div class="flex flex-1">{levelSelect}</div>
            {buttons}
          </div>
          <div class="join">
            {logTypeSelect}
            {searchInput}
          </div>
        </div>
      ) : (
        <div class="flex items-center justify-between gap-2 p-2">
          <div class="flex items-center gap-2">
            {levelSelect}
            <div class="join w-96">
              {logTypeSelect}
              {searchInput}
            </div>
          </div>
          {buttons}
        </div>
      )

      return <CtrlsBar>{content}</CtrlsBar>
    }
  },
})