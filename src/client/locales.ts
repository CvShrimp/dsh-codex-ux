/** `codex` namespace dictionaries for the dsh-codex-ux conversation view. */
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

/** Locale namespace owned by this plugin. */
export const NS = 'codex'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'view.label': 'Codex',
  'workedFor': '工作了 {duration}',
  'workedUnknown': '已工作',
  'workingFor': '工作中 {duration}',
  'workingUnknown': '工作中',
  'duration.hours': '{hours} 小时 {minutes} 分',
  'duration.hoursOnly': '{hours} 小时',
  'duration.minutes': '{minutes} 分 {seconds} 秒',
  'duration.minutesOnly': '{minutes} 分',
  'duration.seconds': '{seconds} 秒',
  'group.commands.one': '运行了 {count} 条命令',
  'group.commands.other': '运行了 {count} 条命令',
  'group.images.one': '查看了 {count} 张图片',
  'group.images.other': '查看了 {count} 张图片',
  'group.edits.one': '编辑了 {count} 个文件',
  'group.edits.other': '编辑了 {count} 个文件',
  'group.tools.one': '调用了 {count} 个工具',
  'group.tools.other': '调用了 {count} 个工具',
  'group.thoughts': '思考了一会儿',
  'row.ran': '运行',
  'row.viewed': '查看',
  'row.edited': '编辑',
  'row.used': '调用',
  'row.running': '进行中',
  'notice.turnError': '本轮以错误结束。',
  'notice.maxTokens': '回复已达到输出 token 上限。',
  'notice.retry.scheduled': '等待重试…',
  'notice.retry.started': '正在重试…',
  'notice.retry.cancelled': '已取消重试',
  'notice.retry': '正在重试…',
  'history.loading': '正在加载对话…',
  'history.error': '无法加载对话：{message}',
  'history.loadOlder': '加载更早消息',
  'history.loadingOlder': '加载中…',
  'image.alt': '图片',
  'image.pending': '正在加载图片…',
  'image.failed': '图片不可用',
  'markdown.copy': '复制',
  'markdown.copied': '已复制',
  'markdown.footnotes': '脚注',
  'message.you': '你',
  'receipt.label': '本轮变更',
  'receipt.editedFiles.one': '已编辑 {count} 个文件',
  'receipt.editedFiles.other': '已编辑 {count} 个文件',
  'receipt.openFileNamed': '打开 {name}',
} satisfies Record<string, string>

/** Key union of the codex namespace. */
export type CodexKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** dsh-codex-ux conversation view copy. */
    codex: CodexKey
  }
}

/** English dictionary, checked complete against the zh key set. */
export const en = {
  'view.label': 'Codex',
  'workedFor': 'Worked for {duration}',
  'workedUnknown': 'Worked',
  'workingFor': 'Working for {duration}',
  'workingUnknown': 'Working',
  'duration.hours': '{hours}h {minutes}m',
  'duration.hoursOnly': '{hours}h',
  'duration.minutes': '{minutes}m {seconds}s',
  'duration.minutesOnly': '{minutes}m',
  'duration.seconds': '{seconds}s',
  'group.commands.one': 'Ran {count} command',
  'group.commands.other': 'Ran {count} commands',
  'group.images.one': 'Viewed {count} image',
  'group.images.other': 'Viewed {count} images',
  'group.edits.one': 'Edited {count} file',
  'group.edits.other': 'Edited {count} files',
  'group.tools.one': 'Used {count} tool',
  'group.tools.other': 'Used {count} tools',
  'group.thoughts': 'Thought for a while',
  'row.ran': 'Ran',
  'row.viewed': 'Viewed',
  'row.edited': 'Edited',
  'row.used': 'Used',
  'row.running': 'Running',
  'notice.turnError': 'The turn ended with an error.',
  'notice.maxTokens': 'The reply hit the output token limit.',
  'notice.retry.scheduled': 'Waiting to retry…',
  'notice.retry.started': 'Retrying…',
  'notice.retry.cancelled': 'Retry cancelled',
  'notice.retry': 'Retrying…',
  'history.loading': 'Loading conversation…',
  'history.error': 'Could not load the conversation: {message}',
  'history.loadOlder': 'Load earlier messages',
  'history.loadingOlder': 'Loading…',
  'image.alt': 'Image',
  'image.pending': 'Loading image…',
  'image.failed': 'Image unavailable',
  'markdown.copy': 'Copy',
  'markdown.copied': 'Copied',
  'markdown.footnotes': 'Footnotes',
  'message.you': 'You',
  'receipt.label': 'Turn changes',
  'receipt.editedFiles.one': 'Edited {count} file',
  'receipt.editedFiles.other': 'Edited {count} files',
  'receipt.openFileNamed': 'Open {name}',
} satisfies Record<CodexKey, string>
