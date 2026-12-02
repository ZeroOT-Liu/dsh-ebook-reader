/**
 * Client half of the ebook reader: one right-Sidebar tab type.
 *
 * The type reaches the Sidebar through its public path only — the definition
 * into `ctx.sidebarRightTabs`, the body into the keyed `sidebar.right.pane.tab`
 * seat, the chip title into `sidebar.right.pane.tab.title` — exactly as the
 * shipped `text` preview does. Nothing here reaches into the Sidebar's store,
 * its panes, or its history.
 *
 * Everything a book needs is done in this file:
 *
 *   - the container layers (ZIP central directory + `DecompressionStream`,
 *     PalmDB/PalmDOC) because no browser API opens those formats;
 *   - the parsers, which all produce the same ordered chapter list;
 *   - the reading surface, which is the only part a user sees.
 *
 * Formats are recognised by their bytes first and their suffix second, since a
 * `.txt` renamed from `.epub` is common and a suffix proves nothing.
 *
 * The file's bytes come from this plugin's own host route, which resolves a
 * session-relative path and streams the file. Nothing is uploaded anywhere.
 */
window.__ModuleLoader__.load({
  id: 'dsh-ebook-reader',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-ebook-reader'

    /** This implementation's identity in the tab system. */
    const ID = 'dsh-ebook-reader'
    /** The tab kind; a page type opened by kind. */
    const KIND = 'ebook'
    /** Addresses this type claims: every file address, so the reader wins a book. */
    const PATTERNS = ['dsh-resource://file/[\\s\\S]+']

    const FILE_ROUTE = '/api/dsh-ebook-reader/file'
    const LIST_ROUTE = '/api/dsh-ebook-reader/list'
    const SHELF_ROUTE = '/api/dsh-ebook-reader/shelf'
    const PICK_ROUTE = '/api/dsh-ebook-reader/pick'

    /**
     * Suffixes this type CLAIMS, with the label the UI shows.
     *
     * Claiming is the consequential list: an `extension`-band type outranks every
     * viewer DSH ships, so anything named here opens in this reader instead of
     * whatever opened it before. That is why `.md` and `.pdf` are absent —
     * Markdown has a good shipped preview and a PDF has a better one, and taking
     * either over would make ordinary documents worse to satisfy a book that
     * happens to use the same suffix. `.txt` stays because a plain-text book IS
     * the case the reader exists for.
     */
    const CLAIM_SUFFIXES = {
      '.epub': 'EPUB',
      '.mobi': 'MOBI',
      '.azw': 'AZW',
      '.azw3': 'AZW3',
      '.prc': 'MOBI',
      '.pdb': 'MOBI',
      '.fb2': 'FB2',
      '.txt': 'TXT',
    }

    /**
     * Suffixes the PARSER understands, which is a superset of the claimed ones.
     *
     * `.md` and `.pdf` appear here because a book can be reached by name from the
     * reader's own library or path field, where claiming a link was never the
     * question.
     */
    const PARSE_SUFFIXES = {
      ...CLAIM_SUFFIXES,
      '.md': 'Markdown',
      '.markdown': 'Markdown',
      '.text': 'TXT',
      '.pdf': 'PDF',
    }

    /* ------------------------------------------------------------- copy */

    const zh = {
      'guide.title': '电子书',
      'guide.description': '在右侧栏阅读 EPUB、MOBI、AZW3、FB2 与 TXT',
      'toc': '目录',
      'tocEmpty': '这本书没有目录',
      'tocToggle': '显示／隐藏目录',
      'tocExpand': '展开子目录',
      'tocCollapse': '收起子目录',
      'search': '搜索',
      'searchHint': '搜索全书内容…',
      'searchNoResults': '没有找到匹配内容',
      'searchCount': '找到 {n} 处',
      'searching': '正在搜索…',
      'bookmarks': '书签',
      'noBookmarks': '还没有书签。点工具条上的书签图标添加当前位置。',
      'addBookmark': '添加书签',
      'deleteBookmark': '删除书签',
      'exportBookmarks': '导出为 Markdown',
      'pagedMode': '翻页模式',
      'scrollMode': '连续滚动',
      'keyScheme': '按键方案',
      'keysArrows': '方向键',
      'keysWasd': 'WASD',
      'keySchemeHint': '方向键/WASD：上下小步滚动，左右切换章节',
      'coverPage': '封面页',
      'showCover': '显示',
      'hideCover': '不显示',
      'startReading': '开始阅读',
      'readingProgress': '阅读进度',
      'chapterShort': '第{n}章',
      'loading': '正在打开…',
      'loadFailed': '打开失败',
      'emptyChapter': '这一章没有内容',
      'chapter': '第 {n} 章',
      'untitled': '未命名',
      'settings': '阅读设置',
      'fontSize': '字号',
      'fontFamily': '字体',
      'fontHost': '跟随应用',
      'fontSans': '黑体',
      'fontSerif': '衬线',
      'fontMono': '等宽',
      'lineHeight': '行距',
      'theme': '配色',
      'width': '版心',
      'themePaper': '纸白',
      'themeSepia': '米黄',
      'themeNight': '夜间',
      'themeInk': '墨黑',
      'themeAuto': '跟随主题',
      'widthNarrow': '窄',
      'widthNormal': '标准',
      'widthWide': '宽',
      'prev': '上一章',
      'next': '下一章',
      'prevChapterShort': '← 上一章',
      'nextChapterShort': '下一章 →',
      'endOfBook': '已是最后一章',
      'startOfBook': '已是第一章',
      'chapterNav': '章节导航',
      'reload': '重新打开',
      'openFile': '打开文件',
      'library': '工作区里的电子书',
      'libraryEmpty': '工作区里没有找到电子书',
      'libraryFilter': '筛选书单',
      'libraryFilterHint': '按名字筛选…',
      'libraryNoMatch': '没有匹配的书',
      'sortRecent': '按最近阅读排序',
      'sortName': '按名字排序',
      'sortToggle': '切换排序方式',
      'libraryScanning': '正在查找…',
      'pathPrompt': '输入电子书路径',
      'pathPromptHint': '相对于工作区，或填绝对路径',
      'go': '打开',
      'shelf': '我的书架',
      'shelfHint': '添加的书和阅读进度会保存在本机，任何对话都能接着读',
      'addToShelf': '加入书架',
      'addBooks': '添加书籍…',
      'addPathPrompt': '输入书籍路径（工作区相对路径或绝对路径）',
      'removeFromShelf': '从书架移除',
      'shelfEmpty': '书架还是空的。输入路径添加一本书，或在工作区里找到书后点开。',
      'savedHere': '已加入书架',
      'workspaceBooks': '当前工作区的书',
      'drm': '这本书有 DRM 保护，无法读取',
      'pdfNote': 'PDF 使用浏览器内置查看器，字号与配色由浏览器控制',
      'closeSettings': '关闭设置',
      'lineHeightTighter': '收紧行距',
      'lineHeightLooser': '放宽行距',
      'retry': '重试',
      'fontSmaller': '减小字号',
      'fontLarger': '放大字号',
      'errNotFound': '找不到这个文件，可能已被移动或删除。',
      'errNotAFile': '这个路径不是文件。',
      'errTooLarge': '这本书太大了，超出了单本大小上限。',
      'errTooLargeWith': '这本书超过了单本 {size} 的上限。',
      'errOutsideRoots': '这个路径不在允许读取的目录里。',
      'errNoWorkspace': '当前会话没有工作目录，请改用绝对路径。',
      'errNotEpub': '这个文件不是完好的 EPUB 包。',
      'errDamaged': '文件内容异常，无法安全打开（可能已损坏或过大）。请换一个文件，或转成 EPUB 后重试。',
    }

    const en = {
      'guide.title': 'Ebook',
      'guide.description': 'Read EPUB, MOBI, AZW3, FB2 and TXT in the sidebar',
      'toc': 'Contents',
      'tocEmpty': 'This book has no table of contents',
      'tocToggle': 'Show or hide the contents',
      'tocExpand': 'Expand sub-sections',
      'tocCollapse': 'Collapse sub-sections',
      'search': 'Search',
      'searchHint': 'Search the whole book…',
      'searchNoResults': 'No matches found',
      'searchCount': '{n} matches',
      'searching': 'Searching…',
      'bookmarks': 'Bookmarks',
      'noBookmarks': 'No bookmarks yet. Press the bookmark button to mark this spot.',
      'addBookmark': 'Add bookmark',
      'deleteBookmark': 'Delete bookmark',
      'exportBookmarks': 'Export as Markdown',
      'pagedMode': 'Paged',
      'scrollMode': 'Scroll',
      'keyScheme': 'Key layout',
      'keysArrows': 'Arrow keys',
      'keysWasd': 'WASD',
      'keySchemeHint': 'Arrows/WASD: up-down scroll, left-right change chapter',
      'coverPage': 'Cover page',
      'showCover': 'Show',
      'hideCover': 'Hide',
      'startReading': 'Start reading',
      'readingProgress': 'Reading progress',
      'chapterShort': 'Ch {n}',
      'loading': 'Opening…',
      'loadFailed': 'Could not open',
      'emptyChapter': 'This chapter is empty',
      'chapter': 'Chapter {n}',
      'untitled': 'Untitled',
      'settings': 'Reading settings',
      'fontSize': 'Font size',
      'fontFamily': 'Font',
      'fontHost': 'Host',
      'fontSans': 'Sans',
      'fontSerif': 'Serif',
      'fontMono': 'Mono',
      'lineHeight': 'Line height',
      'theme': 'Theme',
      'width': 'Measure',
      'themePaper': 'Paper',
      'themeSepia': 'Sepia',
      'themeNight': 'Night',
      'themeInk': 'Ink',
      'themeAuto': 'Follow theme',
      'widthNarrow': 'Narrow',
      'widthNormal': 'Normal',
      'widthWide': 'Wide',
      'prev': 'Previous chapter',
      'next': 'Next chapter',
      'prevChapterShort': '← Previous',
      'nextChapterShort': 'Next →',
      'endOfBook': 'This is the last chapter',
      'startOfBook': 'This is the first chapter',
      'chapterNav': 'Chapter navigation',
      'reload': 'Reopen',
      'openFile': 'Open a file',
      'library': 'Ebooks in this workspace',
      'libraryEmpty': 'No ebooks found in this workspace',
      'libraryFilter': 'Filter the library',
      'libraryFilterHint': 'Filter by name…',
      'libraryNoMatch': 'No books match that filter',
      'sortRecent': 'Sort by recently read',
      'sortName': 'Sort by name',
      'sortToggle': 'Toggle sort order',
      'libraryScanning': 'Looking…',
      'pathPrompt': 'Path to an ebook',
      'pathPromptHint': 'Relative to the workspace, or an absolute path',
      'go': 'Open',
      'shelf': 'My shelf',
      'shelfHint': 'Books and reading positions are saved locally and follow you into every conversation',
      'addToShelf': 'Add to shelf',
      'addBooks': 'Add books…',
      'addPathPrompt': 'Book path (workspace-relative or absolute)',
      'removeFromShelf': 'Remove from shelf',
      'shelfEmpty': 'Your shelf is empty. Type a path above to add a book, or open one found in the workspace.',
      'savedHere': 'On shelf',
      'workspaceBooks': 'Books in this workspace',
      'drm': 'This book is DRM-protected and cannot be read',
      'pdfNote': 'PDF uses the browser viewer; its font and colours are not controlled here',
      'closeSettings': 'Close settings',
      'lineHeightTighter': 'Tighter lines',
      'lineHeightLooser': 'Looser lines',
      'retry': 'Retry',
      'fontSmaller': 'Smaller text',
      'fontLarger': 'Larger text',
      'errNotFound': 'That file is not there any more — it may have been moved or deleted.',
      'errNotAFile': 'That path is not a file.',
      'errTooLarge': 'This book is larger than the per-file limit.',
      'errTooLargeWith': 'This book is larger than the {size} limit.',
      'errOutsideRoots': 'That path is not inside a readable directory.',
      'errNoWorkspace': 'This session has no working directory, so use an absolute path.',
      'errNotEpub': 'That file is not a valid EPUB package.',
      'errDamaged': 'The file looks damaged or too large to open safely. Try another file, or convert it to EPUB and retry.',
    }

    /* ------------------------------------------------------------ styles */

    /*
     * Only `--dsw-alias-*` tokens are read from the host, and every one of them
     * falls back so a renamed token degrades the look rather than breaking it.
     * The reader's own paper, sepia, and ink palettes are literal on purpose:
     * they are the user's chosen page colour, not the application chrome.
     */
    const css = `
/* Hidden overflow + contained overscroll on the root keep wheel momentum from
   chaining into DSH's own sidebar once the reader hits its top or bottom edge.
   Without it, one extra notch scrolled the whole panel and the book appeared to
   jump — the "cannot scroll back" feeling. */
.ebr { display: flex; flex-direction: column; height: 100%; min-height: 0; position: relative;
  overflow: hidden; overscroll-behavior: contain;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--dsw-font-xs-13-font-family, inherit); }

/* ------------------------------------------------------------------ header */
.ebr_head { display: flex; align-items: center; gap: 6px; flex: 0 0 auto;
  padding: 6px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.16)); }
.ebr_title { flex: 1 1 auto; min-width: 0; font-size: 12px; font-weight: 600;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ebr_sub { color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); font-weight: 400; }
.ebr_tools { display: flex; align-items: center; gap: 2px; flex: 0 0 auto; }
.ebr_btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  border: 0; background: transparent; color: var(--dsw-alias-label-secondary, inherit);
  border-radius: 6px; padding: 3px 6px; cursor: pointer; font: inherit; font-size: 11px;
  line-height: 16px; min-width: 24px; }
.ebr_btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)); }
.ebr_btn[aria-pressed="true"] { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.16));
  color: var(--dsw-alias-label-primary, inherit); }
.ebr_btn:disabled { opacity: .45; cursor: default; }
.ebr_btn:disabled:hover { background: transparent; }
.ebr_btn:focus-visible { outline: 2px solid var(--dsw-alias-link, #4d6bfe); outline-offset: -2px; }

/* ------------------------------------------------------------------- body */
.ebr_main { flex: 1 1 auto; display: flex; min-height: 0; position: relative; }

/* The contents float over the text, never beside it: a sidebar is too narrow
   to split in two without leaving a column too thin to read. */
.ebr_toc { position: absolute; top: 0; left: 0; bottom: 0; z-index: 4;
  width: min(86%, 280px); overflow-y: auto; overscroll-behavior: contain;
  padding: 6px 0 12px;
  border-right: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.16));
  background: var(--dsw-alias-bg-layer-2, rgba(44,44,46,1));
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0,0,0,.18)); }
.ebr_tocRow { display: block; width: 100%; text-align: left; border: 0; background: transparent;
  color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 12px; line-height: 18px;
  padding: 4px 10px; cursor: pointer; border-radius: 0 6px 6px 0; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; }
.ebr_tocRow:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.10)); }
.ebr_tocRow:focus-visible, .ebr_libRow:focus-visible, .ebr_swatch:focus-visible,
.ebr_seg button:focus-visible, .ebr_stepper button:focus-visible {
  outline: 2px solid var(--dsw-alias-link, #4d6bfe); outline-offset: -2px; }
.ebr_tocRow--active { color: var(--dsw-alias-link, #4d6bfe); font-weight: 600;
  background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.10)); }
.ebr_tocRow--sub { padding-left: 22px; font-size: 11px; }
.ebr_tocEmpty { padding: 14px 12px; color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); font-size: 12px; }
.ebr_tocCaret { display: inline-block; width: 12px; flex: 0 0 auto; opacity: .7; }
/* The row being read carries a coloured caret and a left rule so the eye finds
   it in a long list even when the highlight alone is subtle. */
.ebr_tocRow--active .ebr_tocCaret { opacity: 1; }

/* End-of-chapter navigation: one clear step forwards or backwards. */
.ebr_chapNav { display: flex; gap: 8px; align-items: stretch; justify-content: space-between;
  margin: 22px 0 8px; padding-top: 14px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.16)); }
.ebr_chapBtn { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px;
  padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; text-align: left;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22));
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-secondary, inherit); }
.ebr_chapBtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12));
  border-color: var(--dsh-alias-link, #4d6bfe); }
.ebr_chapBtn--next { text-align: right; align-items: flex-end; }
.ebr_chapBtnDir { font-size: 11px; font-weight: 600; color: var(--dsh-alias-link, #4d6bfe); }
.ebr_chapBtnTitle { font-size: 12px; max-width: 100%; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.ebr_chapEdge { flex: 1 1 0; display: flex; align-items: center; justify-content: center;
  font-size: 11px; padding: 8px 10px; border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l1, rgba(127,127,127,.2));
  color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); }

/* Reading progress: a thin rule under the header plus a text summary. */
.ebr_progress { flex: 0 0 auto; padding: 0 10px 5px; }
.ebr_progressTrack { height: 2px; border-radius: 2px; overflow: hidden;
  background: var(--dsw-alias-border-l1, rgba(127,127,127,.18)); }
.ebr_progressFill { display: block; height: 100%;
  background: var(--dsw-alias-link, #4d6bfe); transition: width .15s ease-out; }
.ebr_progressText { display: block; margin-top: 3px; text-align: right; font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); }
@media (prefers-reduced-motion: reduce) {
  .ebr_progressFill { transition: none; }
}

/* Native wheel scrolling must stay instantaneous. Smooth scrolling animates
   every wheel delta, so rapid wheel events stack and the page shoots past the
   spot you wanted — unreadable in a narrow sidebar. Programmatic jumps opt
   into animation explicitly where needed. */
.ebr_page { flex: 1 1 auto; min-width: 0; overflow-y: auto; overscroll-behavior: contain;
  scroll-behavior: auto; }
.ebr_pageInner { padding: 18px 18px 64px; max-width: 100%; margin: 0 auto; }
.ebr_pageInner--narrow { max-width: 34rem; }
.ebr_pageInner--wide { max-width: 56rem; }

/* Reading column: the prose itself. Literal colours because the reader chose them. */
.ebr_read { font-size: var(--ebr-font-size, 16px); line-height: var(--ebr-line-height, 1.75);
  letter-spacing: .01em; }
.ebr_read p { margin: 0 0 .9em; text-indent: 2em; }
.ebr_read h1, .ebr_read h2, .ebr_read h3, .ebr_read h4 {
  line-height: 1.35; margin: 1.4em 0 .7em; font-weight: 600; text-indent: 0; }
.ebr_read h1 { font-size: 1.5em; }
.ebr_read h2 { font-size: 1.25em; }
.ebr_read h3 { font-size: 1.1em; }
.ebr_read h1:first-child, .ebr_read h2:first-child, .ebr_read h3:first-child { margin-top: 0; }
.ebr_read img { max-width: 100%; height: auto; display: block; margin: 1em auto; }
.ebr_read blockquote { margin: 1em 1.2em; padding-left: .9em; border-left: 3px solid currentColor;
  opacity: .82; }
.ebr_read ul, .ebr_read ol { margin: 0 0 1em 1.2em; padding: 0; }
.ebr_read li { margin: .25em 0; }
.ebr_read hr { border: 0; border-top: 1px solid currentColor; opacity: .25; margin: 1.6em 0; }
.ebr_read table { border-collapse: collapse; margin: 1em 0; max-width: 100%; }
.ebr_read td, .ebr_read th { border: 1px solid currentColor; padding: 3px 7px; opacity: .9; }
.ebr_read em { font-style: italic; }
.ebr_read strong { font-weight: 600; }
.ebr_read sup, .ebr_read sub { font-size: .72em; }
.ebr_read ruby rt { font-size: .55em; }
.ebr_pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.ebr_pre p { text-indent: 0; margin: 0 0 .75em; }
.ebr_pdf { width: 100%; height: 100%; border: 0; display: block; background: transparent; }

/* Rotated pages: a sidebar is tall and narrow, so PDFs get more height. */
.ebr_notice { display: flex; flex-direction: column; gap: 8px; align-items: flex-start;
  padding: 18px; color: var(--dsw-alias-label-secondary, inherit); font-size: 12px; line-height: 1.6; }
.ebr_noticeTitle { font-weight: 600; color: var(--dsw-alias-label-primary, inherit); font-size: 13px; }
.ebr_error { color: var(--dsw-alias-state-error-primary, #e5534b); }

/* --------------------------------------------------------------- settings */
.ebr_panel { position: absolute; top: 0; right: 0; z-index: 5; width: min(268px, 92vw);
  display: flex; flex-direction: column; gap: 12px; padding: 12px;
  border-radius: 0 0 0 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.2));
  border-top: 0; border-right: 0;
  background: var(--dsw-alias-bg-layer-2, rgba(44,44,46,1));
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0,0,0,.18));
  max-height: 100%; overflow-y: auto; }
.ebr_field { display: flex; flex-direction: column; gap: 5px; }
.ebr_label { font-size: 11px; color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); }
.ebr_row { display: flex; align-items: center; gap: 6px; }
.ebr_stepper { display: flex; align-items: center; gap: 2px; border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.2)); overflow: hidden; }
.ebr_stepper button { border: 0; background: transparent; color: inherit; cursor: pointer;
  font: inherit; font-size: 14px; line-height: 1; padding: 4px 9px; }
.ebr_stepper button:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)); }
.ebr_stepper button:disabled { opacity: .4; cursor: default; }
.ebr_value { flex: 1 1 auto; text-align: center; font-size: 12px;
  font-variant-numeric: tabular-nums; }
.ebr_swatches { display: flex; gap: 6px; flex-wrap: wrap; }
.ebr_swatch { width: 30px; height: 30px; border-radius: 7px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.3));
  display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 600;
  line-height: 1; }
.ebr_swatch[aria-pressed="true"] { outline: 2px solid var(--dsw-alias-link, #4d6bfe); outline-offset: 1px; }

/* Search results: a scrollable list under the query field. */
.ebr_searchPanel { width: min(300px, 94vw); }
.ebr_searchResults { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; min-height: 0; max-height: 46vh; }
.ebr_searchRow { display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left;
  border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer;
  padding: 5px 6px; border-radius: 6px; }
.ebr_searchRow:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)); }
.ebr_searchRow:focus-visible { outline: 2px solid var(--dsw-alias-link, #4d6bfe); outline-offset: -2px; }
.ebr_searchTitle { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary, inherit); }
.ebr_searchExcerpt { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1));
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.ebr_bookmarkRow { display: flex; align-items: center; gap: 2px; }

/* Opening cover */
.ebr_cover { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 16px; padding: 24px; overflow-y: auto; text-align: center; }
.ebr_coverImg { max-width: 100%; max-height: 60%; object-fit: contain;
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0,0,0,.18)); }
.ebr_coverFallback { font-size: 18px; font-weight: 600; }
.ebr_coverMeta { display: flex; flex-direction: column; gap: 4px; }
.ebr_coverTitle { font-size: 14px; font-weight: 600; }
.ebr_seg { display: flex; border-radius: 7px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.2)); }
.ebr_seg button { flex: 1 1 0; border: 0; background: transparent; color: inherit; cursor: pointer;
  font: inherit; font-size: 11px; padding: 4px 0; }
.ebr_seg button[aria-pressed="true"] { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.18)); font-weight: 600; }

/* ------------------------------------------------------------------ library */
.ebr_lib { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; overflow-y: auto; }
.ebr_hint { padding: 0 10px; font-size: 11px; color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); }
.ebr_addBtn { display: block; width: calc(100% - 16px); margin: 4px 8px 6px; padding: 7px 10px;
  border: 1px solid var(--dsh-alias-link, #4d6bfe); border-radius: 7px; cursor: pointer;
  background: var(--dsh-alias-link, #4d6bfe); color: #fff; font: inherit; font-size: 12px; font-weight: 600; }
.ebr_addBtn:hover:not(:disabled) { filter: brightness(1.08); }
.ebr_addBtn:disabled { opacity: .6; cursor: default; }
.ebr_shelfRow { display: flex; align-items: center; gap: 4px; }
.ebr_shelfRow .ebr_libRow { flex: 1 1 auto; min-width: 0; }
.ebr_delBtn { flex: 0 0 auto; color: var(--dsh-alias-error-text, #e06060); }
.ebr_libRow { display: flex; align-items: baseline; gap: 8px; width: 100%; text-align: left;
  border: 0; background: transparent; color: var(--dsw-alias-label-secondary, inherit);
  border-radius: 7px; padding: 6px 8px; cursor: pointer; font: inherit; font-size: 12px; }
.ebr_libRow:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.10)); }
.ebr_libName { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ebr_libKind { flex: 0 0 auto; font-size: 10px; color: var(--dsw-alias-label-tertiary, rgba(150,150,150,1)); }
.ebr_path { display: flex; gap: 6px; }
.ebr_input { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 12px; padding: 5px 8px;
  border-radius: 7px; color: var(--dsw-alias-label-primary, inherit);
  background: var(--dsw-alias-bg-layer-1, transparent);
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.25)); }
.ebr_input:focus-visible { outline: 2px solid var(--dsw-alias-link, #4d6bfe); outline-offset: -1px; }
.ebr_spin { display: inline-block; width: 12px; height: 12px; border-radius: 50%;
  border: 2px solid currentColor; border-top-color: transparent; animation: ebr-spin .8s linear infinite; }
@keyframes ebr-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .ebr_spin { animation-duration: 2.4s; }
  .ebr_page { scroll-behavior: auto; }
}
`

    /**
     * The paper palettes.
     *
     * `auto` reads the host's own surface, so the reader matches the application
     * in either theme; the other three are fixed because a reader picking sepia
     * expects sepia at midnight.
     */
    const THEMES = {
      auto: {
        label: 'themeAuto',
        bg: 'transparent',
        fg: 'inherit',
        swatch: 'linear-gradient(135deg, #ffffff 0 50%, #1e1e1e 50% 100%)',
        swatchText: '',
      },
      paper: {
        label: 'themePaper',
        bg: '#fbfaf7',
        fg: '#22201d',
        swatch: '#fbfaf7',
        swatchText: '#22201d',
      },
      sepia: {
        label: 'themeSepia',
        bg: '#f5ecd9',
        fg: '#4a3b28',
        swatch: '#f5ecd9',
        swatchText: '#4a3b28',
      },
      night: {
        label: 'themeNight',
        bg: '#17181b',
        fg: '#b9bcc2',
        swatch: '#17181b',
        swatchText: '#b9bcc2',
      },
      ink: {
        label: 'themeInk',
        bg: '#000000',
        fg: '#8f9298',
        swatch: '#000000',
        swatchText: '#8f9298',
      },
    }

    const FONT_SIZES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 32]
    const LINE_HEIGHTS = [1.4, 1.55, 1.7, 1.85, 2.0, 2.2]
    const WIDTHS = ['narrow', 'normal', 'wide']
    /** Keyboard schemes: arrow keys or WASD. PageUp/Down always scroll in both. */
    const KEY_SCHEMES = ['arrows', 'wasd']

    /**
     * Reading fonts.
     *
     * Each entry is a CSS stack, and it inherits the host's own UI font first
     * so "host" really means "whatever the user already chose in the app".
     * The named families are generic CSS families plus common CJK faces: an
     * explicit "Songti SC" is what makes Chinese prose render as a serif rather
     * than whatever the OS default is.
     */
    const FONTS = {
      host: null, // inherit: no override at all
      sans: '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", system-ui, sans-serif',
      serif: '"Songti SC", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, serif',
      mono: '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
    }
    const FONT_KEYS = Object.keys(FONTS)

    /* ------------------------------------------------------- preferences */

    const PREFS_KEY = 'dsh-ebook-reader.prefs.v1'

    function readPrefs() {
      // The contents start closed: at 300px wide, a 44% contents column leaves
      // barely 120px of prose, which is not a page anyone can read.
      const fallback = {
        fontSize: 16, lineHeight: 1.75, theme: 'auto', width: 'normal',
        toc: false, font: 'host', paged: false, cover: true, keys: 'arrows',
      }
      try {
        const raw = window.localStorage.getItem(PREFS_KEY)
        if (raw === null) return fallback
        const parsed = JSON.parse(raw)
        return {
          fontSize: Number.isFinite(parsed?.fontSize) ? clamp(parsed.fontSize, 12, 32) : fallback.fontSize,
          lineHeight: Number.isFinite(parsed?.lineHeight) ? clamp(parsed.lineHeight, 1.2, 2.6) : fallback.lineHeight,
          theme: typeof parsed?.theme === 'string' && parsed.theme in THEMES ? parsed.theme : fallback.theme,
          width: WIDTHS.includes(parsed?.width) ? parsed.width : fallback.width,
          toc: typeof parsed?.toc === 'boolean' ? parsed.toc : fallback.toc,
          font: FONT_KEYS.includes(parsed?.font) ? parsed.font : fallback.font,
          paged: typeof parsed?.paged === 'boolean' ? parsed.paged : fallback.paged,
          cover: typeof parsed?.cover === 'boolean' ? parsed.cover : fallback.cover,
          keys: KEY_SCHEMES.includes(parsed?.keys) ? parsed.keys : fallback.keys,
        }
      } catch {
        return fallback
      }
    }

    function writePrefs(prefs) {
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
      } catch {
        // A blocked storage write must not break reading.
      }
    }

    /* ------------------------------------------------------------ progress */

    const PROGRESS_KEY = 'dsh-ebook-reader.progress.v1'
    /** Keep at most this many books' positions in localStorage. */
    const PROGRESS_LIMIT = 200

    /** The shared shelf as last seen from the host, mirrored into localStorage. */
    let shelfBooks = {}
    let shelfDirty = new Map()
    let shelfTimer = null

    /**
     * Merge a shelf fetched from the host into the local mirror. The host is
     * authoritative, so its entries win; localStorage keeps working when the
     * route is unavailable.
     */
    function applyShelf(shelf) {
      if (shelf === undefined) return
      shelfBooks = shelf.books ?? {}
      const table = readProgressTable()
      const incoming = shelf.progress ?? {}
      for (const [path, entry] of Object.entries(incoming)) {
        if (entry !== null && typeof entry === 'object') {
          const local = table[path]
          // Prefer whichever side was updated more recently.
          if (local === undefined || (Number(entry.updatedAt) || 0) >= (Number(local.updatedAt) || 0)) {
            table[path] = entry
          }
        }
      }
      try {
        window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(table))
      } catch {
        // A blocked store must not break reading.
      }
    }

    /** Queue a shelf operation, flushing a small batch shortly afterwards. */
    function queueShelfOp(op) {
      shelfDirty.set(`${op.type}:${op.path ?? ''}`, op)
      if (shelfTimer !== null) return
      shelfTimer = setTimeout(() => {
        shelfTimer = null
        const ops = Array.from(shelfDirty.values())
        shelfDirty = new Map()
        void updateShelf(ops).then((shelf) => {
          applyShelf(shelf)
        }).catch(() => {
          // The local mirror still works; a later write will retry.
        })
      }, 400)
    }

    /** Read the progress table, tolerating a damaged value. */
    function readProgressTable() {
      try {
        const raw = window.localStorage.getItem(PROGRESS_KEY)
        const parsed = raw === null ? null : JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      } catch {
        return {}
      }
    }

    /**
     * The remembered position in one book.
     *
     * A fraction of the scrollable height is stored rather than a pixel offset,
     * so a position survives a font-size change or a different sidebar width.
     * @param path - the file path, which identifies the book.
     * @returns the remembered chapter and fraction, or `undefined`.
     */
    function readProgress(path) {
      const entry = readProgressTable()[String(path)]
      if (entry === null || typeof entry !== 'object') return undefined
      const chapter = Number(entry.chapter)
      const fraction = Number(entry.fraction)
      if (!Number.isInteger(chapter) || chapter < 0) return undefined
      return {
        chapter,
        fraction: Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0,
        updatedAt: Number(entry.updatedAt) || 0,
      }
    }

    /** Remember one position, evicting the oldest entries when the table grows. */
    function writeProgress(path, chapter, fraction) {
      try {
        const table = readProgressTable()
        table[String(path)] = { chapter, fraction: clamp(fraction, 0, 1), updatedAt: Date.now() }
        const keys = Object.keys(table)
        if (keys.length > PROGRESS_LIMIT) {
          keys
            .sort((left, right) => (table[left]?.updatedAt ?? 0) - (table[right]?.updatedAt ?? 0))
            .slice(0, keys.length - PROGRESS_LIMIT)
            .forEach((key) => { delete table[key] })
        }
        window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(table))
        // Mirror the same position to the shared shelf so it survives a new
        // conversation, a new workspace, or a cleared localStorage.
        queueShelfOp({ type: 'progress', path: String(path), chapter, fraction: clamp(fraction, 0, 1), updatedAt: Date.now() })
      } catch {
        // Progress is a convenience; a full or blocked store must not break reading.
      }
    }

    /** Add a book to the shared shelf. */
    function addToShelf(path) {
      const key = String(path)
      const entry = { path: key, name: basenameOf(key) || key, addedAt: Date.now() }
      shelfBooks[key] = entry
      queueShelfOp({ type: 'add', path: key, addedAt: entry.addedAt })
    }

    /** Remove a book and its progress from the shared shelf. */
    function removeFromShelf(path) {
      const key = String(path)
      delete shelfBooks[key]
      queueShelfOp({ type: 'remove', path: key })
    }

    /* ---------------------------------------------------------- bookmarks */

    const BOOKMARK_KEY = 'dsh-ebook-reader.bookmarks.v1'

    function readBookmarks() {
      try {
        const raw = window.localStorage.getItem(BOOKMARK_KEY)
        const parsed = raw === null ? null : JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    }

    /** Save one bookmark, keeping a book's marks ordered by chapter/position. */
    function writeBookmark(mark) {
      try {
        const marks = readBookmarks().filter((entry) => entry.id !== mark.id)
        marks.push(mark)
        marks.sort((a, b) => a.path.localeCompare(b.path) || a.chapter - b.chapter || a.fraction - b.fraction)
        window.localStorage.setItem(BOOKMARK_KEY, JSON.stringify(marks))
      } catch {
        // Bookmarks are a convenience; a blocked store must not break reading.
      }
    }

    function removeBookmark(id) {
      try {
        window.localStorage.setItem(BOOKMARK_KEY, JSON.stringify(readBookmarks().filter((entry) => entry.id !== id)))
      } catch {
        // Ignore storage failures.
      }
    }

    /** Export marks as Markdown, with the book title as a heading. */
    function exportBookmarks(marks, t) {
      const lines = [`# ${t('bookmarks')}`, '']
      let current = null
      for (const mark of marks.slice().sort((a, b) => a.path.localeCompare(b.path) || a.chapter - b.chapter)) {
        if (mark.path !== current) {
          current = mark.path
          lines.push(`## ${mark.bookTitle ?? basenameOf(mark.path)}`, '')
        }
        const where = `${t('chapterShort').replace('{n}', String(mark.chapter + 1))} · ${Math.round(mark.fraction * 100)}%`
        lines.push(mark.note
          ? `- [${where}] ${mark.note}`
          : `- ${where}`)
      }
      return lines.join('\n')
    }

    function clamp(value, low, high) {
      return Math.min(high, Math.max(low, value))
    }

    /* --------------------------------------------------------- addressing */

    /**
     * The file a `dsh-resource://file/…` address names.
     *
     * The Workspace Files grammar: `session/<sessionId>/<path>`, where the path
     * is relative to that session's workspace root, keeps its leading slashes to
     * mean "absolute", and preserves `..` segments for the host to resolve. An
     * `absolute/<path>` address carries no session and can only be read through
     * a route that does not need one.
     * @param address - the tab's content address.
     * @returns the session and path, or `undefined` when the address is not a file.
     */
    function parseFileAddress(address) {
      const text = String(address ?? '')
      const prefix = 'dsh-resource://file/'
      if (!text.startsWith(prefix)) return undefined
      const rest = text.slice(prefix.length)
      if (rest.startsWith('session/')) {
        const after = rest.slice('session/'.length)
        const slash = after.indexOf('/')
        if (slash <= 0) return undefined
        return { scope: 'session', sessionId: after.slice(0, slash), path: decodePath(after.slice(slash + 1)) }
      }
      if (rest.startsWith('absolute/')) {
        return { scope: 'absolute', sessionId: undefined, path: decodePath(rest.slice('absolute/'.length)) }
      }
      return undefined
    }

    function decodePath(raw) {
      try {
        // Leading slashes survive the trip: they mark an absolute path.
        const leading = /^\/+/.exec(raw)?.[0] ?? ''
        return leading + decodeURIComponent(raw.slice(leading.length))
      } catch {
        return raw
      }
    }

    /**
     * The address for a path in a session — what this tab opens other files with.
     *
     * The grammar keeps a leading slash to mean "absolute" (`session/<id>//srv/x`),
     * and that is enough for a POSIX path. A Windows path is different: `D:\books\a.epub`
     * has no leading slash, so encoding it verbatim would name a RELATIVE file
     * called `D:\books\a.epub` and the host would resolve it against the workspace.
     * `absolute/<path>` is the form that carries such a path without a session,
     * so a drive-lettered or UNC path uses it.
     * @param sessionId - the session the open is made from.
     * @param path - the file to open.
     * @returns the address.
     */
    function fileAddressFor(sessionId, path) {
      const normalized = String(path).replace(/\\/g, '/')
      const encode = (value) => value.split('/').map((segment) => encodeURIComponent(segment)).join('/')

      // A drive letter (`D:/…`) or a UNC path (`//server/share/…`) is absolute
      // but does not start with `/`, so it cannot use the leading-slash form.
      if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//')) {
        return `dsh-resource://file/absolute/${encode(normalized)}`
      }
      return `dsh-resource://file/session/${sessionId}/${encode(normalized)}`
    }

    function basenameOf(path) {
      const name = String(path ?? '')
      const slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'))
      return slash === -1 ? name : name.slice(slash + 1)
    }

    function suffixOf(path) {
      const base = basenameOf(path)
      const dot = base.lastIndexOf('.')
      return dot <= 0 ? '' : base.slice(dot).toLowerCase()
    }

    function titleOfPath(path) {
      return basenameOf(path).replace(/\.[^.]+$/, '')
    }

    /* ------------------------------------------------- reading the bytes */

    /**
     * Fetch one book through this plugin's host route.
     * @param sessionId - the session whose workspace resolves a relative path.
     * @param path - the file to read.
     * @param signal - the tab's lifetime; aborts the request.
     * @returns the file's bytes.
     */
    async function fetchBook(sessionId, path, signal) {
      const query = new URLSearchParams({ sessionId: sessionId ?? '', path })
      const response = await fetch(`${FILE_ROUTE}?${query.toString()}`, {
        credentials: 'same-origin',
        signal,
        headers: { accept: '*/*' },
      })
      if (!response.ok) {
        // The host answers a failure as JSON with a code; a size refusal also
        // carries the cap, which is what lets the message name a real number.
        let code = `HTTP ${response.status}`
        let limit
        try {
          const payload = await response.json()
          if (typeof payload?.error === 'string') code = payload.error
          if (Number.isFinite(payload?.limit)) limit = payload.limit
        } catch {
          // A non-JSON failure keeps the status line.
        }
        throw Object.assign(new Error(code), { limit })
      }
      return new Uint8Array(await response.arrayBuffer())
    }

    /* ---------------------------------------------------- shared shelf API */

    /** Ask the host to open its native file chooser; returns chosen paths. */
    async function pickBooks(signal) {
      const response = await fetch(PICK_ROUTE, {
        credentials: 'same-origin',
        signal,
        headers: { accept: 'application/json' },
      })
      if (!response.ok) {
        let error = `HTTP ${response.status}`
        try {
          const payload = await response.json()
          if (typeof payload?.error === 'string') error = payload.error
        } catch { /* keep the status line */ }
        throw new Error(error)
      }
      const payload = await response.json()
      if (payload?.ok !== true) throw new Error(payload?.error ?? 'pick failed')
      return Array.isArray(payload.paths) ? payload.paths.filter((p) => typeof p === 'string') : []
    }

    /** Load the shared shelf (books + progress) from the host. */
    async function fetchShelf(signal) {
      const response = await fetch(SHELF_ROUTE, {
        credentials: 'same-origin',
        signal,
        headers: { accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const payload = await response.json()
      if (payload?.ok !== true) throw new Error(payload?.error ?? 'shelf failed')
      return {
        books: payload.books !== null && typeof payload.books === 'object' && !Array.isArray(payload.books) ? payload.books : {},
        progress: payload.progress !== null && typeof payload.progress === 'object' && !Array.isArray(payload.progress) ? payload.progress : {},
      }
    }

    /** Apply shelf operations; the task body carries the whole updated shelf. */
    async function updateShelf(ops, signal) {
      const response = await fetch(SHELF_ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ops }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const payload = await response.json()
      if (payload?.ok !== true) throw new Error(payload?.error ?? 'shelf failed')
      return {
        books: payload.books ?? {},
        progress: payload.progress ?? {},
      }
    }

    /** Scan the workspace for readable books. */
    async function fetchLibrary(sessionId, signal) {
      const query = new URLSearchParams({ sessionId: sessionId ?? '' })
      const response = await fetch(`${LIST_ROUTE}?${query.toString()}`, {
        credentials: 'same-origin',
        signal,
        headers: { accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const payload = await response.json()
      if (payload?.ok !== true) throw new Error(payload?.error ?? 'scan failed')
      return Array.isArray(payload.entries) ? payload.entries : []
    }

    /* ---------------------------------------------------- container: ZIP */

    /** Read every entry in a ZIP central directory. */
    function readZipDirectory(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      let eocd = -1
      const floor = Math.max(0, bytes.length - 0xffff - 22)
      for (let offset = bytes.length - 22; offset >= floor; offset -= 1) {
        if (view.getUint32(offset, true) === 0x06054b50) {
          eocd = offset
          break
        }
      }
      if (eocd === -1) throw new Error('not a ZIP archive')

      const count = view.getUint16(eocd + 10, true)
      let cursor = view.getUint32(eocd + 16, true)
      const entries = new Map()
      for (let index = 0; index < count; index += 1) {
        if (cursor + 46 > bytes.length) break
        if (view.getUint32(cursor, true) !== 0x02014b50) break
        const method = view.getUint16(cursor + 10, true)
        let compressedSize = view.getUint32(cursor + 20, true)
        let uncompressedSize = view.getUint32(cursor + 24, true)
        const nameLength = view.getUint16(cursor + 28, true)
        const extraLength = view.getUint16(cursor + 30, true)
        const commentLength = view.getUint16(cursor + 32, true)
        let headerOffset = view.getUint32(cursor + 42, true)
        const rawName = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
        const name = decodeName(rawName)

        if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || headerOffset === 0xffffffff) {
          const zip64 = readZip64(bytes, view, cursor + 46 + nameLength, extraLength)
          if (zip64 !== undefined) {
            uncompressedSize = zip64.uncompressedSize ?? uncompressedSize
            compressedSize = zip64.compressedSize ?? compressedSize
            headerOffset = zip64.headerOffset ?? headerOffset
          }
        }

        entries.set(name, { name, method, compressedSize, uncompressedSize, headerOffset })
        cursor += 46 + nameLength + extraLength + commentLength
      }
      return entries
    }

    function readZip64(bytes, view, offset, length) {
      let cursor = offset
      const end = offset + length
      while (cursor + 4 <= end) {
        const id = view.getUint16(cursor, true)
        const size = view.getUint16(cursor + 2, true)
        if (id === 0x0001) {
          let field = cursor + 4
          const stop = field + size
          const out = {}
          if (field + 8 <= stop) { out.uncompressedSize = Number(view.getBigUint64(field, true)); field += 8 }
          if (field + 8 <= stop) { out.compressedSize = Number(view.getBigUint64(field, true)); field += 8 }
          if (field + 8 <= stop) { out.headerOffset = Number(view.getBigUint64(field, true)) }
          return out
        }
        cursor += 4 + size
      }
      return undefined
    }

    function decodeName(raw) {
      try {
        const name = new TextDecoder('utf-8', { fatal: false }).decode(raw)
        return name.includes('\uFFFD') ? decodeWindows1252(raw) : name
      } catch {
        return decodeWindows1252(raw)
      }
    }

    /** Inflate one entry. */
    async function readZipEntry(bytes, entry) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const header = entry.headerOffset
      if (view.getUint32(header, true) !== 0x04034b50) throw new Error(`corrupt entry "${entry.name}"`)
      const nameLength = view.getUint16(header + 26, true)
      const extraLength = view.getUint16(header + 28, true)
      const start = header + 30 + nameLength + extraLength
      if (start < 0 || start > bytes.length || entry.compressedSize > bytes.length) {
        throw new Error(`corrupt entry "${entry.name}"`)
      }
      const raw = bytes.subarray(start, start + entry.compressedSize)
      if (entry.method === 0) return raw.slice()
      if (entry.method !== 8) throw new Error(`unsupported compression in "${entry.name}"`)
      if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot inflate ZIP entries')
      // Guard the declared size: a corrupt ZIP can claim a huge uncompressed
      // length, and an unbounded inflate would exhaust the renderer's memory.
      safeInflatedSize(bytes, entry.uncompressedSize, entry.name)
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    }

    /* --------------------------------------------------- text decoding */

    function decodeText(bytes) {
      if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        return normalizeNewlines(new TextDecoder('utf-8').decode(bytes.subarray(3)))
      }
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return normalizeNewlines(new TextDecoder('utf-16le').decode(bytes.subarray(2)))
      }
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return normalizeNewlines(new TextDecoder('utf-16be').decode(bytes.subarray(2)))
      }
      const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      const broken = (utf8.match(/\uFFFD/g) ?? []).length
      // Chinese books written before UTF-8 are usually GB18030; decoding them as
      // UTF-8 turns most of the text into replacement characters, so the share
      // of those is a dependable signal rather than a guess.
      if (broken > 0 && broken > utf8.length * 0.002) {
        for (const encoding of ['gb18030', 'big5', 'shift_jis']) {
          try {
            const decoded = new TextDecoder(encoding, { fatal: false }).decode(bytes)
            const bad = (decoded.match(/\uFFFD/g) ?? []).length
            if (bad < broken / 4) return normalizeNewlines(decoded)
          } catch {
            // No decoder for that encoding in this build.
          }
        }
      }
      return normalizeNewlines(utf8)
    }

    function decodeWindows1252(bytes) {
      try {
        return new TextDecoder('windows-1252').decode(bytes)
      } catch {
        let out = ''
        for (let index = 0; index < bytes.length; index += 1) out += String.fromCharCode(bytes[index])
        return out
      }
    }

    function normalizeNewlines(text) {
      return text.replace(/\r\n?/g, '\n')
    }

    function decodeEntities(text) {
      return String(text)
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#x([0-9a-f]+);/gi, (_, code) => safeCodePoint(Number.parseInt(code, 16)))
        .replace(/&#(\d+);/g, (_, code) => safeCodePoint(Number(code)))
        .replace(/&amp;/g, '&')
    }

    function safeCodePoint(value) {
      if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return ''
      try {
        return String.fromCodePoint(value)
      } catch {
        return ''
      }
    }

    function stripTags(html) {
      return decodeEntities(String(html).replace(/<[^>]*>/g, ' '))
    }

    /* -------------------------------------------------- archive paths */

    function resolveArchivePath(base, href) {
      const hash = href.indexOf('#')
      const rawPath = hash === -1 ? href : href.slice(0, hash)
      const fragment = hash === -1 ? '' : href.slice(hash + 1)
      let decoded = rawPath
      try {
        decoded = decodeURIComponent(rawPath)
      } catch {
        // Use the reference as written.
      }
      const segments = decoded.startsWith('/')
        ? decoded.slice(1).split('/')
        : [...base.split('/').filter((segment) => segment !== ''), ...decoded.split('/')]
      const out = []
      for (const segment of segments) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') {
          out.pop()
          continue
        }
        out.push(segment)
      }
      return { path: out.join('/'), fragment }
    }

    function archiveDirOf(path) {
      const slash = path.lastIndexOf('/')
      return slash === -1 ? '' : path.slice(0, slash + 1)
    }

    /* -------------------------------------------------------- EPUB parse */

    async function parseEpub(bytes, fallbackTitle) {
      const entries = readZipDirectory(bytes)
      const container = entries.get('META-INF/container.xml')
      if (container === undefined) throw new Error('no META-INF/container.xml')

      const containerXml = decodeText(await readZipEntry(bytes, container))
      const opfPath = firstMatch(containerXml, /<rootfile\b[^>]*full-path\s*=\s*["']([^"']+)["']/i)
      if (opfPath === null) throw new Error('no package document named')

      const opfEntry = entries.get(opfPath)
      if (opfEntry === undefined) throw new Error(`package "${opfPath}" missing`)

      const opfXml = decodeText(await readZipEntry(bytes, opfEntry))
      const opfDir = archiveDirOf(opfPath)
      const title = firstMatch(opfXml, /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i)
      const author = firstMatch(opfXml, /<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/i)

      const manifest = new Map()
      for (const match of opfXml.matchAll(/<item\b([^>]*)\/?>/gi)) {
        const id = attributeOf(match[1], 'id')
        const href = attributeOf(match[1], 'href')
        if (id === null || href === null) continue
        manifest.set(id, { id, href, mediaType: attributeOf(match[1], 'media-type') ?? '', properties: attributeOf(match[1], 'properties') ?? '' })
      }

      const spine = []
      for (const match of opfXml.matchAll(/<itemref\b([^>]*)\/?>/gi)) {
        const idref = attributeOf(match[1], 'idref')
        if (idref !== null) spine.push(idref)
      }

      const toc = await readEpubToc(bytes, entries, manifest, opfDir)
      const assets = collectAssets(bytes, entries, manifest, opfDir)

      // The cover is declared either by <meta name="cover" content="id"> or by
      // an item whose id/properties say "cover". Keeping it as a reference
      // means the bytes are inflated only if the user actually shows the cover.
      let coverId = firstMatch(opfXml, /<meta\b[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["']/i)
      let coverItem = coverId !== null ? manifest.get(coverId) : undefined
      if (coverItem === undefined) {
        coverItem = [...manifest.values()].find((item) =>
          /cover/i.test(item.id ?? '') || item.properties.split(/\s+/).includes('cover-image'))
      }
      const coverPath = coverItem !== undefined
        ? resolveArchivePath(opfDir, coverItem.href).path
        : undefined
      const cover = coverPath !== undefined && assets.has(coverPath) ? coverPath : undefined

      // Build the chapter list WITHOUT inflating their XHTML. An EPUB can have
      // hundreds of spine documents; decoding them all at open time made the
      // whole expanded tree live in memory at once. Each chapter keeps only
      // its ZIP entry reference, and the book gets a bounded loader below.
      const chapters = []
      for (let index = 0; index < spine.length; index += 1) {
        const item = manifest.get(spine[index])
        if (item === undefined) continue
        const archivePath = resolveArchivePath(opfDir, item.href).path
        const entry = entries.get(archivePath)
        if (entry === undefined) continue
        chapters.push({
          id: item.id || `spine-${index}`,
          // The book's own TOC names most chapters. Without one, the file name
          // is an honest fallback; the real heading is discovered when the
          // chapter is first opened and the title seat can refresh then.
          title: toc.titleOf(archivePath) ?? basenameOf(archivePath) ?? undefined,
          level: toc.levelOf(archivePath) ?? 0,
          archivePath,
          _entry: entry,
        })
      }

      if (chapters.length === 0) throw new Error('no readable chapters in the spine')

      // A small LRU of expanded chapters. Opening a chapter inflates just that
      // entry and its neighbours stay hot; distant ones are evicted so a long
      // book cannot grow memory without bound.
      const cache = new Map()
      const loadChapter = async (index) => {
        const cached = cache.get(index)
        if (cached !== undefined) {
          // Refresh recency.
          cache.delete(index)
          cache.set(index, cached)
          return cached
        }
        const chapter = chapters[index]
        if (chapter === undefined) return {}
        const raw = decodeText(await readZipEntry(bytes, chapter._entry))
        const content = { html: extractBody(raw) }
        cache.set(index, content)
        if (cache.size > 10) cache.delete(cache.keys().next().value)
        return content
      }

      // Bind every TOC entry to the spine chapter that holds it.
      //
      // The parsed TOC is a separate document (nav or NCX) whose links point at
      // archive paths plus a fragment. The reader only ever renders spine
      // chapters, so an entry is useful only once we know which chapter to open
      // and, optionally, where inside that chapter to land. Keeping this
      // mapping HERE — where both lists exist — means the UI never has to guess
      // from a path again.
      const tocEntries = toc.entries.map((entry, order) => {
        const chapterIndex = chapters.findIndex((chapter) => chapter.archivePath === entry.id)
        return {
          id: `${entry.id}#${entry.fragment}`,
          order,
          title: entry.title,
          level: entry.level,
          chapterIndex,
          fragment: entry.fragment,
        }
      })

      return {
        format: 'epub',
        title: title !== null ? decodeEntities(stripTags(title)).trim() : fallbackTitle,
        author: author !== null ? decodeEntities(stripTags(author)).trim() : undefined,
        chapters,
        assets,
        cover,
        toc: tocEntries,
        loadChapter,
      }
    }

    /**
     * Every image a chapter might reference, keyed by its archive path.
     *
     * The bytes are not inflated here: a book with two hundred illustrations
     * would otherwise decompress all of them before the first page appeared.
     * Each entry carries a `loadBytes()` that inflates once and memoises the
     * bytes; the chapter makes a fresh Blob URL for each mount.
     */
    function collectAssets(bytes, entries, manifest, opfDir) {
      const assets = new Map()
      for (const item of manifest.values()) {
        const type = item.mediaType.toLowerCase()
        if (!type.startsWith('image/')) continue
        const path = resolveArchivePath(opfDir, item.href).path
        const entry = entries.get(path)
        if (entry === undefined) continue
        // Cache the INFLATED BYTES, not a Blob URL. A URL belongs to one mount
        // of a chapter: ChapterBody revokes it on unmount, so a cached URL would
        // be dead the second time the same chapter is opened. Bytes are stable
        // for the life of the book and can produce a fresh URL on every mount.
        let cached
        assets.set(path, {
          path,
          type,
          loadBytes: () => {
            if (cached !== undefined) return cached
            cached = readZipEntry(bytes, entry).then((data) =>
              isSafeImageType(type) ? data : undefined).catch(() => undefined)
            return cached
          },
        })
      }
      return assets
    }

    /**
     * Types the browser will decode harmlessly.
     *
     * SVG is excluded: an SVG can carry script and external references, and it
     * would run in this page's origin rather than an isolated frame. A book that
     * uses SVG art simply shows no image there.
     */
    function isSafeImageType(type) {
      return type === 'image/png' || type === 'image/jpeg' || type === 'image/jpg'
        || type === 'image/gif' || type === 'image/webp' || type === 'image/bmp'
    }

    async function readEpubToc(bytes, entries, manifest, opfDir) {
      const titleByPath = new Map()
      const levelByPath = new Map()
      const list = []

      const collect = (href, label, level) => {
        if (href === null || label === null) return
        const resolved = resolveArchivePath(opfDir, href)
        const clean = decodeEntities(stripTags(label)).replace(/\s+/g, ' ').trim()
        if (clean === '') return
        if (!titleByPath.has(resolved.path)) {
          titleByPath.set(resolved.path, clean)
          levelByPath.set(resolved.path, level)
        }
        list.push({ id: resolved.path, title: clean, level, fragment: resolved.fragment })
      }

      const navItem = [...manifest.values()].find((item) => item.properties.split(/\s+/).includes('nav'))
      if (navItem !== undefined) {
        const navEntry = entries.get(resolveArchivePath(opfDir, navItem.href).path)
        if (navEntry !== undefined) {
          const navHtml = decodeText(await readZipEntry(bytes, navEntry))
          const navBlock = firstMatch(navHtml, /<nav\b[^>]*epub:type\s*=\s*["']toc["'][^>]*>([\s\S]*?)<\/nav>/i)
          const scope = navBlock ?? navHtml
          let depth = 0
          let found = 0
          // Nesting is carried by `<ol>` around `<li>`: each `<ol>` is one level,
          // which is how a TOC's shape is recoverable without a document parse.
          const tokenPattern = /<\/?ol\b|<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
          let token
          while ((token = tokenPattern.exec(scope)) !== null) {
            const text = token[0]
            if (text.startsWith('</ol')) {
              depth = Math.max(0, depth - 1)
              continue
            }
            if (/^<ol\b/i.test(text)) {
              depth += 1
              continue
            }
            collect(token[1], token[2], Math.max(0, depth - 1))
            found += 1
          }
          if (found > 0) {
            return { entries: list, titleOf: (path) => titleByPath.get(path), levelOf: (path) => levelByPath.get(path) }
          }
        }
      }

      const ncxItem = [...manifest.values()].find((item) => item.mediaType === 'application/x-dtbncx+xml')
        ?? [...manifest.values()].find((item) => item.href.toLowerCase().endsWith('.ncx'))
      if (ncxItem !== undefined) {
        const ncxEntry = entries.get(resolveArchivePath(opfDir, ncxItem.href).path)
        if (ncxEntry !== undefined) {
          const ncxXml = decodeText(await readZipEntry(bytes, ncxEntry))
          const pointPattern = /<navPoint\b[^>]*>([\s\S]*?)(?=<navPoint\b|<\/navMap>)/gi
          let point
          while ((point = pointPattern.exec(ncxXml)) !== null) {
            const inner = point[1]
            const src = firstMatch(inner, /<content\b[^>]*src\s*=\s*["']([^"']+)["']/i)
            const label = firstMatch(inner, /<text\b[^>]*>([\s\S]*?)<\/text>/i)
            collect(src, label, 0)
          }
        }
      }

      return { entries: list, titleOf: (path) => titleByPath.get(path), levelOf: (path) => levelByPath.get(path) }
    }

    function extractBody(xhtml) {
      const body = firstMatch(xhtml, /<body\b[^>]*>([\s\S]*?)<\/body>/i)
      return body ?? xhtml
    }

    function headingOf(html) {
      const heading = firstMatch(html, /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i)
      if (heading === null) return null
      const text = stripTags(heading).replace(/\s+/g, ' ').trim()
      return text === '' ? null : text
    }

    function attributeOf(attributes, name) {
      return firstMatch(attributes, new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))
    }

    function firstMatch(source, pattern) {
      const match = pattern.exec(source)
      return match === null ? null : match[1]
    }

    /* -------------------------------------------------------- MOBI parse */

    function isMobi(bytes) {
      if (bytes.length < 78) return false
      const type = String.fromCharCode(bytes[60], bytes[61], bytes[62], bytes[63])
      const creator = String.fromCharCode(bytes[64], bytes[65], bytes[66], bytes[67])
      return type === 'BOOK' && creator === 'MOBI'
    }

    /**
     * Kindle HUFF/CDIC decompression (PalmDOC compression type 17480).
     *
     * Unlike PalmDOC's LZ77, this is a canonical Huffman code over a shared
     * phrase dictionary: each variable-length code maps straight to a phrase
     * index. The tables are big-endian and codes within a length run backwards
     * (largest code -> phrase 0), which is the detail most implementations get
     * wrong. Offsets used here are ABSOLUTE within record 0 (0x70/0x74); some
     * references quote 0x60/0x64 relative to the start of the MOBI header.
     *
     * Ported from libmobi / KindleUnpack (see docs/HUFF-CDIC-NOTES.md).
     */
    class HuffCdicReader {
      constructor() {
        this.cache = null       // 256 decoded top-byte entries
        this.mincode = []
        this.maxcode = []
        this.dictionary = []
      }

      /** Parse a HUFF record (magic "HUFF\0\0\0\x18"). */
      loadHuff(huff) {
        const view = new DataView(huff.buffer, huff.byteOffset, huff.byteLength)
        if (huff.length < 24 || String.fromCharCode(huff[0], huff[1], huff[2], huff[3]) !== 'HUFF') {
          throw new Error('invalid HUFF record')
        }
        const off1 = view.getUint32(8, false)
        const off2 = view.getUint32(12, false)

        this.cache = []
        for (let i = 0; i < 256; i += 1) {
          const v = view.getUint32(off1 + i * 4, false)
          const codelen = v & 0x1f
          const term = (v & 0x80) !== 0
          const maxcode = (((v >>> 8) + 1) << (32 - codelen)) - 1
          this.cache.push({ codelen, term, maxcode })
        }

        this.mincode = [0]
        this.maxcode = [0]
        for (let codelen = 1; codelen <= 32; codelen += 1) {
          const min = view.getUint32(off2 + (codelen - 1) * 8, false)
          const max = view.getUint32(off2 + (codelen - 1) * 8 + 4, false)
          this.mincode.push(min << (32 - codelen))
          this.maxcode.push(((max + 1) << (32 - codelen)) - 1)
        }
      }

      /** Parse one CDIC record (magic "CDIC\0\0\0\x10"), appending phrases. */
      loadCdic(cdic) {
        const view = new DataView(cdic.buffer, cdic.byteOffset, cdic.byteLength)
        if (cdic.length < 16 || String.fromCharCode(cdic[0], cdic[1], cdic[2], cdic[3]) !== 'CDIC') {
          throw new Error('invalid CDIC record')
        }
        const phrases = view.getUint32(8, false)
        const bits = view.getUint32(12, false)
        const count = Math.min(1 << bits, phrases - this.dictionary.length)
        for (let i = 0; i < count; i += 1) {
          const offset = view.getUint16(16 + i * 2, false)
          const at = 16 + offset
          if (at + 2 > cdic.length) break
          const flagWord = view.getUint16(at, false)
          const length = flagWord & 0x7fff
          const leaf = (flagWord & 0x8000) !== 0
          this.dictionary.push({
            bytes: cdic.subarray(at + 2, Math.min(cdic.length, at + 2 + length)),
            leaf,
          })
        }
      }

      /** Expand one compressed record into a byte array. */
      unpack(data, depth = 0) {
        if (depth > 24 || this.cache === null) throw new Error('HUFF decompression limit')
        const totalBits = data.length * 8
        // A single bit cursor replaces libmobi's 64-bit window: JavaScript
        // Numbers lose precision past 2^53, so shifting a 64-bit window is not
        // safe. Reading 32 bits at the cursor is exact and equivalent.
        let bit = 0
        const out = []

        for (;;) {
          if (bit + 32 > totalBits) {
            // Fewer than 32 bits remain; a partial read is still decodable.
            if (bit >= totalBits) break
          }
          const code = this.read32(data, bit)
          const entry = this.cache[code >>> 24]
          if (entry === undefined) break
          let codelen = entry.codelen
          let maxcode = entry.maxcode
          if (!entry.term) {
            // mincode is stored in 32-bit space (already shifted), so the
            // comparison is against the full code, as in libmobi/KindleUnpack.
            while (codelen < 32 && code < this.mincode[codelen]) codelen += 1
            maxcode = this.maxcode[codelen] ?? maxcode
          }
          if (codelen === 0 || codelen > 32 || bit + codelen > totalBits) break

          bit += codelen
          const index = (maxcode - code) >>> (32 - codelen)
          const phrase = this.dictionary[index]
          if (phrase === undefined) break
          let bytes = phrase.bytes
          if (!phrase.leaf) {
            bytes = this.unpack(bytes, depth + 1)
            phrase.bytes = bytes
            phrase.leaf = true
          }
          out.push(bytes)
        }

        const size = out.reduce((sum, chunk) => sum + chunk.length, 0)
        if (!Number.isFinite(size) || size > 512 * 1024 * 1024) {
          throw new Error('book text too large to read')
        }
        const result = new Uint8Array(size)
        let at = 0
        for (const chunk of out) { result.set(chunk, at); at += chunk.length }
        return result
      }

      /** Read 32 big-endian bits starting at an arbitrary bit offset. */
      read32(data, bitOffset) {
        let value = 0
        for (let i = 0; i < 32; i += 1) {
          const at = bitOffset + i
          const bit = at < 0 || at >= data.length * 8 ? 0 : (data[at >>> 3] >>> (7 - (at & 7))) & 1
          value = value * 2 + bit
        }
        return value >>> 0
      }
    }

    function parseMobi(bytes, fallbackTitle) {
      const records = readRecordOffsets(bytes)
      if (records.length < 3) throw new Error('too few PalmDB records')

      const record0 = sliceRecord(bytes, records, 0)
      if (record0.length < 16) throw new Error('no PalmDOC header')
      const view = new DataView(record0.buffer, record0.byteOffset, record0.byteLength)
      const compression = view.getUint16(0, false)
      const textLength = view.getUint32(4, false)
      const textRecordCount = view.getUint16(8, false)
      const encryption = view.getUint16(12, false)

      if (encryption !== 0) return { drm: true, title: fallbackTitle, chapters: [], format: 'mobi' }

      const header = readMobiHeader(bytes, records)
      const title = header?.fullName ?? fallbackTitle

      if (compression !== 1 && compression !== 2 && compression !== 17480) {
        throw new Error(`unknown PalmDOC compression ${compression}`)
      }

      const chunks = []
      let first = header?.textRecordStart ?? 2
      let reader = null

      if (compression === 17480) {
        // HUFF records live at the indices named in record 0 at absolute
        // offsets 0x70 (huff index) and 0x74 (count). They sit among the text
        // records, so the text records are the non-HUFF ones in that range.
        const view0 = new DataView(record0.buffer, record0.byteOffset, record0.byteLength)
        const huffIndex = record0.length >= 0x78 ? view0.getUint32(0x70, false) : 0
        const huffCount = record0.length >= 0x78 ? view0.getUint32(0x74, false) : 0
        if (huffCount === 0 || huffIndex >= records.length) {
          throw new Error('this AZW names no HUFF/CDIC tables')
        }
        reader = new HuffCdicReader()
        reader.loadHuff(sliceRecord(bytes, records, huffIndex))
        for (let i = 1; i < huffCount; i += 1) {
          const cdic = sliceRecord(bytes, records, huffIndex + i)
          if (cdic.length > 0) reader.loadCdic(cdic)
        }
        // Text records precede the HUFF block. Some files place a few records
        // after it too; gather both sides in order and skip the table records.
        for (let index = 2; index < records.length; index += 1) {
          if (index >= huffIndex && index < huffIndex + huffCount) continue
          const raw = sliceRecord(bytes, records, index)
          if (raw.length === 0) continue
          chunks.push(reader.unpack(raw))
        }
      } else {
        for (let index = 0; index < textRecordCount; index += 1) {
          const recordIndex = first + index
          if (recordIndex >= records.length) break
          const raw = sliceRecord(bytes, records, recordIndex)
          if (raw.length === 0) continue
          chunks.push(compression === 2 ? decompressPalmDoc(raw, textLength) : raw)
        }
      }

      let text = decodeText(concat(chunks))
      if (textLength > 0 && textLength < text.length) text = text.slice(0, textLength)

      const chapters = splitMobiText(text)
      if (chapters.length === 0) throw new Error('no readable text')
      return { format: 'mobi', title, author: header?.author, chapters }
    }

    function readRecordOffsets(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const count = view.getUint16(76, false)
      const offsets = []
      for (let index = 0; index < count; index += 1) {
        const at = 78 + index * 8
        if (at + 4 > bytes.length) break
        offsets.push(view.getUint32(at, false))
      }
      return offsets
    }

    function sliceRecord(bytes, records, index) {
      const start = records[index]
      if (start === undefined || start >= bytes.length) return new Uint8Array(0)
      const end = index + 1 < records.length ? records[index + 1] : bytes.length
      return bytes.subarray(start, Math.min(end, bytes.length))
    }

    function readMobiHeader(bytes, records) {
      const record1 = sliceRecord(bytes, records, 1)
      if (record1.length < 24) return undefined
      const view = new DataView(record1.buffer, record1.byteOffset, record1.byteLength)
      const magic = String.fromCharCode(record1[16], record1[17], record1[18], record1[19])
      if (magic !== 'MOBI') return { textRecordStart: 2 }

      // The MOBI header starts at 16 (after the repeated PalmDOC header), and
      // every field below is addressed from THERE, not from record 1's start.
      // Reading them from the record instead silently yields zeros, which is
      // how a book loses its title and author without any error at all.
      const mobi = 16
      const headerLength = view.getUint32(mobi + 4, true)
      const encoding = headerLength >= 12 ? view.getUint32(mobi + 12, true) : 1252
      const fullNameOffset = headerLength >= 0x58 ? view.getUint32(mobi + 0x54, true) : undefined
      const fullNameLength = headerLength >= 0x58 ? view.getUint32(mobi + 0x58, true) : undefined

      let fullName
      if (fullNameOffset !== undefined && fullNameLength !== undefined && fullNameLength > 0) {
        // The offset is already absolute within record 1.
        const absolute = records[1] + fullNameOffset
        if (absolute + fullNameLength <= bytes.length) {
          const raw = bytes.subarray(absolute, absolute + fullNameLength)
          fullName = encoding === 65001 ? new TextDecoder('utf-8').decode(raw) : decodeWindows1252(raw)
        }
      }

      const exth = readExth(record1, view, headerLength, encoding)
      return {
        textRecordStart: 2,
        fullName: fullName?.replace(/\0+$/g, '').trim() || undefined,
        author: exth.author,
      }
    }

    /**
     * Read the EXTH block, which is where a MOBI keeps its author.
     *
     * The MOBI header around it is little-endian, and the PalmDOC header before
     * it is big-endian; the EXTH block is big-endian too. Reading its counts as
     * little-endian yields a plausible-looking but enormous record count, which
     * silently produces no author rather than an error.
     */
    function readExth(record1, view, headerLength, encoding) {
      let cursor = 16 + headerLength
      const isExth = (at) => at + 4 <= record1.length
        && String.fromCharCode(record1[at], record1[at + 1], record1[at + 2], record1[at + 3]) === 'EXTH'
      if (!isExth(cursor)) {
        cursor += 2
        if (!isExth(cursor)) return {}
      }
      if (cursor + 12 > record1.length) return {}
      const count = view.getUint32(cursor + 8, false)
      // A corrupt count must not walk the record: the block length is the bound.
      const blockEnd = Math.min(record1.length, cursor + view.getUint32(cursor + 4, false))
      let at = cursor + 12
      const out = {}
      for (let index = 0; index < count; index += 1) {
        if (at + 8 > blockEnd) break
        const type = view.getUint32(at, false)
        const size = view.getUint32(at + 4, false)
        if (size < 8 || at + size > blockEnd) break
        const value = record1.subarray(at + 8, at + size)
        if (type === 100) out.author = cleanExth(encoding, value)
        if (type === 503) out.subtitle = cleanExth(encoding, value)
        at += size
      }
      return out
    }

    function cleanExth(encoding, raw) {
      const text = String(encoding === 65001 ? new TextDecoder('utf-8').decode(raw) : decodeWindows1252(raw))
      return text.replace(/\0+$/g, '').trim() || undefined
    }

    function concat(chunks) {
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
      const out = new Uint8Array(total)
      let offset = 0
      for (const chunk of chunks) {
        out.set(chunk, offset)
        offset += chunk.length
      }
      return out
    }

    /**
     * PalmDOC LZ77.
     *
     * 0x01–0x08 introduces that many literals; 0x09–0x7f and 0xc0–0xff are
     * themselves (the latter as a space-plus-character pair); 0x80–0xbf carries
     * an 11-bit distance and a 3-bit length.
     */
    function decompressPalmDoc(input, expectedLength) {
      // A corrupt file can claim a multi-gigabyte textLength in its header.
      // Never trust it for allocation: grow geometrically from a small start
      // and cap at a sane size so a bad file fails with a readable error
      // instead of an "Array buffer allocation failed" browser panic.
      const MAX_DECOMPRESSED = 512 * 1024 * 1024
      // `expectedLength` is the WHOLE book's text length in the PalmDOC header,
      // not this record's size — using it here would allocate megabytes per
      // record (thousands of records => allocator exhaustion). Estimate from
      // this record's own compressed size instead; LZ77 expands at most ~8x.
      const perRecordHint = input.length * 8 + 1024
      let capacity = Math.max(4096, Math.min(perRecordHint, MAX_DECOMPRESSED))
      let out = new Uint8Array(capacity)
      let written = 0
      let cursor = 0
      const push = (byte) => {
        if (written >= capacity) {
          if (capacity >= MAX_DECOMPRESSED) throw new Error('book text too large to read')
          capacity = Math.min(capacity * 2, MAX_DECOMPRESSED)
          const grown = new Uint8Array(capacity)
          grown.set(out.subarray(0, written))
          out = grown
        }
        out[written] = byte
        written += 1
      }

      while (cursor < input.length) {
        const byte = input[cursor]
        cursor += 1
        if (byte === 0) {
          push(0)
        } else if (byte <= 0x08) {
          for (let index = 0; index < byte && cursor < input.length; index += 1) {
            push(input[cursor])
            cursor += 1
          }
        } else if (byte <= 0x7f) {
          push(byte)
        } else if (byte <= 0xbf) {
          if (cursor >= input.length) break
          const next = input[cursor]
          cursor += 1
          const pair = (byte << 8) | next
          const distance = (pair >> 3) & 0x07ff
          const length = (pair & 0x07) + 3
          const from = written - distance
          for (let index = 0; index < length; index += 1) {
            push(from + index >= 0 && from + index < written ? out[from + index] : 0)
          }
        } else {
          push(0x20)
          push(byte ^ 0x80)
        }
      }
      return out.subarray(0, written)
    }

    /** Guard a ZIP entry's declared size against a corrupt/huge value. */
    function safeInflatedSize(bytes, declared, name) {
      const MAX_ENTRY = 256 * 1024 * 1024
      if (!Number.isFinite(declared) || declared < 0 || declared > MAX_ENTRY) {
        throw new Error(`chapter too large in "${name}"`)
      }
      return declared
    }

    function splitMobiText(text) {
      const parts = text.split(/<mbp:pagebreak\s*\/?>/i)
      if (parts.length > 1) {
        const chapters = []
        for (let index = 0; index < parts.length; index += 1) {
          const chunk = parts[index].trim()
          if (chunk === '') continue
          chapters.push({ id: `mobi-${index}`, title: firstHeading(chunk) ?? undefined, level: 0, html: chunk })
        }
        if (chapters.length > 0) return chapters
      }

      const headings = [...text.matchAll(/<h[12]\b[^>]*>/gi)]
      if (headings.length > 1) {
        const chapters = []
        for (let index = 0; index < headings.length; index += 1) {
          const start = headings[index].index ?? 0
          const end = index + 1 < headings.length ? (headings[index + 1].index ?? text.length) : text.length
          const chunk = text.slice(start, end).trim()
          if (chunk === '') continue
          chapters.push({ id: `mobi-h${index}`, title: firstHeading(chunk) ?? undefined, level: 0, html: chunk })
        }
        return chapters
      }

      const clean = text.trim()
      return clean === '' ? [] : [{ id: 'mobi-0', title: firstHeading(clean) ?? undefined, level: 0, html: clean }]
    }

    function firstHeading(html) {
      const match = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html)
      if (match === null) return null
      const text = stripTags(match[1]).replace(/\s+/g, ' ').trim()
      return text === '' ? null : text
    }

    /* --------------------------------------------------------- text parse */

    const HEADING_PATTERNS = [
      /^\s{0,3}#{1,4}\s+\S/,
      /^\s*第\s*[0-9零一二三四五六七八九十百千万]+\s*[章节回卷部篇集]/,
      /^\s*[（(【\[]?\s*[0-9零一二三四五六七八九十百]+[、.．)）】\]]\s*\S/,
      /^\s*(?:chapter|part|book|volume|section)\s+[0-9ivxlcdm]+/i,
      /^\s*(?:序章|序言|楔子|前言|引言|后记|尾声|番外|终章)\s*$/,
    ]

    const MAX_CHAPTER_CHARS = 60000

    function parseText(bytes, fallbackTitle, suffix) {
      const text = decodeText(bytes)
      if (text.trim() === '') throw new Error('this file is empty')
      const isMarkdown = suffix === '.md' || suffix === '.markdown'
      const chapters = splitText(text, isMarkdown)
      return { format: 'text', title: fallbackTitle, chapters }
    }

    function splitText(text, isMarkdown) {
      const lines = text.split('\n')
      const chapters = []
      let buffer = []
      let title = null
      let index = 0

      const flush = () => {
        const body = buffer.join('\n').trim()
        buffer = []
        if (body === '' && title === null) return
        const pieces = cutLongBody(body)
        for (let piece = 0; piece < pieces.length; piece += 1) {
          chapters.push({
            id: `text-${index}`,
            title: piece === 0 ? (title ?? undefined) : undefined,
            level: 0,
            text: pieces[piece],
          })
          index += 1
        }
        title = null
      }

      for (const line of lines) {
        if (isHeadingLine(line, isMarkdown)) {
          flush()
          title = line.replace(/^\s*#+\s*/, '').trim()
          continue
        }
        buffer.push(line)
      }
      flush()

      if (chapters.length === 0) return [{ id: 'text-0', level: 0, text }]
      return chapters
    }

    function isHeadingLine(line, isMarkdown) {
      const trimmed = line.trim()
      if (trimmed === '' || trimmed.length > 60) return false
      if (isMarkdown && /^#{1,4}\s+\S/.test(trimmed)) return true
      // The bare `#` pattern belongs to Markdown only: in a plain text file it
      // would turn every commented-out line into a chapter.
      return HEADING_PATTERNS.slice(1).some((pattern) => pattern.test(trimmed))
    }

    function cutLongBody(body) {
      if (body.length <= MAX_CHAPTER_CHARS) return [body]
      const pieces = []
      let rest = body
      while (rest.length > MAX_CHAPTER_CHARS) {
        const window = rest.slice(0, MAX_CHAPTER_CHARS)
        const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'))
        const at = cut > MAX_CHAPTER_CHARS * 0.5 ? cut : MAX_CHAPTER_CHARS
        pieces.push(rest.slice(0, at).trim())
        rest = rest.slice(at).trim()
      }
      if (rest !== '') pieces.push(rest)
      return pieces
    }

    /* ---------------------------------------------------------- FB2 parse */

    function parseFb2(bytes, fallbackTitle) {
      const xml = decodeText(bytes)
      if (xml.indexOf('<body') === -1) throw new Error('no <body> element')
      const title = firstText(xml, /<book-title\b[^>]*>([\s\S]*?)<\/book-title>/i)
      const first = firstText(xml, /<first-name\b[^>]*>([\s\S]*?)<\/first-name>/i)
      const last = firstText(xml, /<last-name\b[^>]*>([\s\S]*?)<\/last-name>/i)
      const author = [first, last].filter(Boolean).join(' ') || undefined

      const chapters = []
      const sections = [...xml.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi)]
      for (let index = 0; index < sections.length; index += 1) {
        const inner = sections[index][1]
        const heading = firstText(inner, /<title\b[^>]*>([\s\S]*?)<\/title>/i)
        chapters.push({
          id: `fb2-${index}`,
          title: heading?.replace(/\s+/g, ' ').trim() || undefined,
          level: 0,
          html: fb2BodyHtml(inner),
        })
      }
      if (chapters.length === 0) {
        const heading = firstText(xml, /<title\b[^>]*>([\s\S]*?)<\/title>/i)
        chapters.push({ id: 'fb2-0', title: heading?.trim() || undefined, level: 0, html: fb2BodyHtml(xml) })
      }
      return { format: 'fb2', title: title?.trim() || fallbackTitle, author, chapters }
    }

    function fb2BodyHtml(inner) {
      return inner
        .replace(/<title\b[^>]*>([\s\S]*?)<\/title>/gi, (_, text) => `<h2>${stripTags(text).trim()}</h2>`)
        .replace(/<subtitle\b[^>]*>([\s\S]*?)<\/subtitle>/gi, (_, text) => `<h3>${stripTags(text).trim()}</h3>`)
        .replace(/<empty-line\s*\/?>/gi, '<br />')
        .replace(/<(epigraph|poem|stanza|cite|annotation)\b[^>]*>/gi, '<blockquote>')
        .replace(/<\/(epigraph|poem|stanza|cite|annotation)>/gi, '</blockquote>')
        .replace(/<strong\b[^>]*>([\s\S]*?)<\/strong>/gi, '<strong>$1</strong>')
        .replace(/<(emphasis|style)\b[^>]*>([\s\S]*?)<\/\1>/gi, '<em>$2</em>')
        .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1')
        .replace(/<image\b[^>]*\/?>/gi, '')
    }

    function firstText(source, pattern) {
      const match = pattern.exec(source)
      if (match === null) return null
      return decodeEntities(stripTags(match[1]))
    }

    /* -------------------------------------------------------- detection */

    function startsWith(bytes, signature) {
      if (bytes.length < signature.length) return false
      return signature.every((byte, index) => bytes[index] === byte)
    }

    function isZip(bytes) {
      if (bytes.length < 4) return false
      if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return false
      return (bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06)
    }

    /**
     * Parse a book's bytes into chapters.
     *
     * The bytes decide, and the suffix breaks ties: a renamed EPUB still opens,
     * and a text file whose first bytes happen to look like something else stays
     * text.
     */
    async function parseBook(bytes, path) {
      const suffix = suffixOf(path)
      const fallbackTitle = titleOfPath(path)
      if (bytes.length === 0) throw new Error('this file is empty')

      if (suffix === '.pdf' || startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) {
        return {
          format: 'pdf',
          title: fallbackTitle,
          chapters: [{ id: 'pdf', title: fallbackTitle, level: 0, text: '' }],
          pdfBytes: bytes,
        }
      }

      if (isZip(bytes)) return await parseEpub(bytes, fallbackTitle)
      if (isMobi(bytes)) return parseMobi(bytes, fallbackTitle)
      if (suffix === '.fb2') return parseFb2(bytes, fallbackTitle)

      return parseText(bytes, fallbackTitle, suffix)
    }

    /* -------------------------------------------------------------- html */

    /**
     * Turn a chapter's markup into a safe DOM tree.
     *
     * `innerHTML` on a body that came out of a book is exactly the injection
     * vector this avoids: the string is parsed in an inert document, every
     * element is checked against an allow-list, and only then is it imported.
     * That covers EPUB XHTML, MOBI's HTML-with-`filepos`, and FB2 mapped to HTML
     * with one rule set.
     */
    const ALLOWED_TAGS = new Set([
      'a', 'abbr', 'b', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'dd',
      'del', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'hr', 'i', 'img', 'ins', 'li', 'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's',
      'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot',
      'th', 'thead', 'tr', 'u', 'ul', 'var',
    ])

    const ALLOWED_ATTRIBUTES = new Set([
      'alt', 'class', 'colspan', 'dir', 'height', 'id', 'lang', 'rowspan', 'span', 'src', 'title', 'width', 'align',
    ])

    /**
     * Elements that are removed with their contents.
     *
     * Everything not in `ALLOWED_TAGS` is unwrapped — its children are hoisted
     * and the element itself dropped, which is what preserves the text inside an
     * unknown styling tag. But unwrapping a `<script>` would hoist its SOURCE
     * TEXT into the page as visible text, and unwrapping a `<style>` would do
     * the same with its rules. These are deleted outright instead.
     */
    const DROPPED_TAGS = new Set([
      'script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed',
      'applet', 'svg', 'math', 'canvas', 'audio', 'video', 'form', 'input',
      'button', 'select', 'option', 'textarea', 'link', 'meta', 'base', 'head',
      'title', 'frame', 'frameset', 'source', 'track', 'map', 'area',
    ])

    /**
     * Sanitise a chapter body into a DOM fragment.
     *
     * An `<img>` never keeps its `src`: the archive path it names is stashed on
     * `data-ebr-asset` and the caller loads those images afterwards, because
     * extraction is asynchronous and sanitising is not. An image whose reference
     * cannot be resolved — a remote URL, a data URL, an archive path the package
     * does not carry — is removed entirely rather than left as a broken box.
     * @param html - the chapter markup.
     * @param assetPathOf - maps a relative `src` to an archive path, or `undefined` to refuse it.
     * @returns a fragment safe to insert.
     */
    function sanitizeHtml(html, assetPathOf) {
      const template = document.createElement('template')
      // A `<template>`'s content is inert: nothing in it runs, fetches, or applies.
      template.innerHTML = String(html ?? '')

      const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT, null)
      const doomed = []
      const dropped = []
      while (walker.nextNode() !== null) {
        const element = walker.currentNode
        const name = element.tagName.toLowerCase()

        if (DROPPED_TAGS.has(name)) {
          dropped.push(element)
          continue
        }
        if (!ALLOWED_TAGS.has(name)) {
          doomed.push(element)
          continue
        }
        for (const attribute of [...element.attributes]) {
          const key = attribute.name.toLowerCase()
          if (!ALLOWED_ATTRIBUTES.has(key)) {
            element.removeAttribute(attribute.name)
            continue
          }
          if (key === 'src') {
            element.removeAttribute('src')
            const archivePath = assetPathOf ? assetPathOf(attribute.value) : undefined
            if (archivePath !== undefined) element.setAttribute('data-ebr-asset', archivePath)
            else dropped.push(element)
          }
        }
        // A live link would let a book navigate the whole application.
        if (name === 'a') element.removeAttribute('href')
      }

      // Dropped elements go with their contents; anything inside one that was
      // separately marked is already covered by removing the ancestor.
      for (const element of dropped) {
        if (element.parentNode !== null) element.parentNode.removeChild(element)
      }

      // Unwrapping is preferable to deleting: a disallowed `<font>` still carries
      // text the reader wants, so its children are hoisted and the element goes.
      for (const element of doomed) {
        const parent = element.parentNode
        if (parent === null) continue
        while (element.firstChild !== null) parent.insertBefore(element.firstChild, element)
        parent.removeChild(element)
      }

      return template.content
    }

    /**
     * Turn a host failure into something a reader can act on.
     *
     * The route answers with a machine code (`not-found`, `too-large`) and a few
     * numbers. Showing those verbatim tells the user nothing about what to do,
     * so each known code maps to a sentence and the numbers become a size.
     * @param t - translator.
     * @param error - the message the fetch threw, or the parsed payload's `error`.
     * @param limit - the byte cap, when the host reported one.
     * @returns the text to show.
     */
    function explainFailure(t, error, limit) {
      const code = String(error ?? '')
      if (code === 'not-found') return t('errNotFound')
      if (code === 'not-a-file') return t('errNotAFile')
      if (code === 'too-large') {
        return limit > 0
          ? t('errTooLargeWith').replace('{size}', formatBytes(limit))
          : t('errTooLarge')
      }
      if (code.includes('outside every allowed root')) return t('errOutsideRoots')
      if (code.includes('no workspace')) return t('errNoWorkspace')
      if (code.includes('not a ZIP') || code.includes('no META-INF')) return t('errNotEpub')
      if (code.includes('DRM')) return t('drm')
      if (code.toLowerCase().includes('array buffer allocation failed')
        || code.includes('too large')
        || code.includes('invalid typed array length')) return t('errDamaged')
      return code
    }

    /** A byte count a person can read: `1.2 MB`. */
    function formatBytes(value) {
      const bytes = Number(value)
      if (!Number.isFinite(bytes) || bytes <= 0) return ''
      if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
      if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
      return `${Math.round(bytes)} B`
    }

    /**
     * Search every chapter of a book for a literal phrase.
     *
     * HTML chapters are stripped to text first, so a match inside a tag or an
     * attribute is not reported as prose. Each hit carries enough context to be
     * useful in a result list and the exact offset used for highlighting.
     * @param book - the parsed book.
     * @param query - the phrase, case-insensitive.
     * @param limit - the maximum number of results to return.
     * @returns the matching rows.
     */
    async function searchBook(book, query, limit = 200) {
      const needle = String(query ?? '').trim().toLowerCase()
      if (needle === '' || book === null) return []
      const results = []
      for (let index = 0; index < book.chapters.length && results.length < limit; index += 1) {
        const chapter = book.chapters[index]
        // A lazy chapter has no content until asked; for a whole-book search
        // every chapter must be materialised, but the book's own LRU evicts
        // them as the scan proceeds so memory stays bounded.
        const loaded = typeof book.loadChapter === 'function'
          ? await book.loadChapter(index)
          : { html: chapter.html, text: chapter.text }
        const html = typeof loaded.html === 'string' ? loaded.html : ''
        const raw = html !== '' ? stripTags(html) : (typeof loaded.text === 'string' ? loaded.text : '')
        const text = raw.replace(/\s+/g, ' ')
        const lower = text.toLowerCase()
        let from = 0
        for (;;) {
          const at = lower.indexOf(needle, from)
          if (at === -1) break
          const start = Math.max(0, at - 24)
          const end = Math.min(text.length, at + needle.length + 40)
          results.push({
            chapter: index,
            title: chapter.title ?? `第 ${index + 1} 章`,
            offset: at,
            // A fraction of the chapter's text, used to scroll a result into
            // view after switching chapters.
            position: text.length > 0 ? at / text.length : 0,
            before: start > 0 ? '…' : '',
            after: end < text.length ? '…' : '',
            excerpt: text.slice(start, end),
          })
          from = at + needle.length
          if (results.length >= limit) break
        }
      }
      return results
    }

    /* -------------------------------------------------------- components */

    function BookIcon(props) {
      const size = props?.size ?? 16
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: false },
        h('path', {
          d: 'M2.5 2.6h4.2a1.8 1.8 0 0 1 1.3.5v10.3a1.5 1.5 0 0 0-1.1-.5H2.5z',
          stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M13.5 2.6H9.3a1.8 1.8 0 0 0-1.3.5v10.3a1.5 1.5 0 0 1 1.1-.5h4.4z',
          stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round',
        }),
      )
    }

    function TocIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M2.5 4h11M2.5 8h11M2.5 12h7', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    function GearIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 2.3, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', {
          d: 'M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        }))
    }

    function RefreshIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M13.2 7.2A5.3 5.3 0 1 0 13 10.6',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
        }),
        h('path', { d: 'M13.4 3v4.2H9.2', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function ChevronIcon(props) {
      const dir = props?.dir === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: dir, stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function BookmarkIcon(props) {
      const filled = props?.filled === true
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M4 2.5h8v11l-4-2.8-4 2.8z',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
          fill: filled ? 'currentColor' : 'none',
        }))
    }

    function SearchIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 7, cy: 7, r: 4.2, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M10.2 10.2 13.5 13.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function LibraryIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 2.2, y: 2.8, width: 3.1, height: 10.4, rx: 0.7, stroke: 'currentColor', strokeWidth: 1.2 }),
        h('rect', { x: 6.6, y: 2.8, width: 3.1, height: 10.4, rx: 0.7, stroke: 'currentColor', strokeWidth: 1.2 }),
        h('path', { d: 'M11.3 3.6l2 .5-1.6 9.1-2-.5z', stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round' }))
    }

    /** One settings group with a label. */
    function Field(props) {
      return h('div', { className: 'ebr_field' },
        h('span', { className: 'ebr_label' }, props.label),
        props.children)
    }

    /** A −/value/+ stepper. */
    function Stepper(props) {
      return h('div', { className: 'ebr_stepper' },
        h('button', {
          type: 'button',
          onClick: props.onDecrement,
          disabled: props.decrementDisabled,
          'aria-label': props.decrementLabel,
        }, '−'),
        h('span', { className: 'ebr_value' }, props.value),
        h('button', {
          type: 'button',
          onClick: props.onIncrement,
          disabled: props.incrementDisabled,
          'aria-label': props.incrementLabel,
        }, '+'))
    }

    /**
     * The reading settings sheet.
     *
     * The things every reader adjusts — face, type size, leading, page colour,
     * and measure — and nothing else, because a narrow sidebar punishes an
     * elaborate settings panel more than a page does.
     */
    function Settings(props) {
      const { prefs, onChange, t } = props
      const sizeAt = FONT_SIZES.indexOf(nearest(FONT_SIZES, prefs.fontSize))
      const heightAt = LINE_HEIGHTS.indexOf(nearest(LINE_HEIGHTS, prefs.lineHeight))

      return h('div', {
        className: 'ebr_panel',
        role: 'group',
        'aria-label': t('settings'),
        // Escape is the expected way out of a panel for a keyboard user; without
        // it the only exit was clicking the gear again.
        onKeyDown: (event) => {
          if (event?.key === 'Escape') {
            event.stopPropagation?.()
            props.onClose?.()
          }
        },
      },
        h('div', { className: 'ebr_row', style: { justifyContent: 'space-between' } },
          h('span', { className: 'ebr_label' }, t('settings')),
          h('button', {
            type: 'button', className: 'ebr_btn', 'aria-label': t('closeSettings'),
            title: t('closeSettings'), onClick: () => props.onClose?.(),
          }, '×')),
        h(Field, { label: t('fontSize') },
          h(Stepper, {
            value: `${Math.round(prefs.fontSize)} px`,
            onDecrement: () => onChange({ fontSize: FONT_SIZES[Math.max(0, sizeAt - 1)] }),
            onIncrement: () => onChange({ fontSize: FONT_SIZES[Math.min(FONT_SIZES.length - 1, sizeAt + 1)] }),
            decrementDisabled: sizeAt <= 0,
            incrementDisabled: sizeAt >= FONT_SIZES.length - 1,
            decrementLabel: t('fontSmaller'),
            incrementLabel: t('fontLarger'),
          })),
        h(Field, { label: t('fontFamily') },
          h('div', { className: 'ebr_seg' },
            FONT_KEYS.map((key) =>
              h('button', {
                key,
                type: 'button',
                'aria-pressed': prefs.font === key,
                onClick: () => onChange({ font: key }),
              }, t(`font${key.charAt(0).toUpperCase()}${key.slice(1)}`))))),
        h(Field, { label: t('lineHeight') },
          h(Stepper, {
            value: prefs.lineHeight.toFixed(2),
            onDecrement: () => onChange({ lineHeight: LINE_HEIGHTS[Math.max(0, heightAt - 1)] }),
            onIncrement: () => onChange({ lineHeight: LINE_HEIGHTS[Math.min(LINE_HEIGHTS.length - 1, heightAt + 1)] }),
            decrementDisabled: heightAt <= 0,
            incrementDisabled: heightAt >= LINE_HEIGHTS.length - 1,
            decrementLabel: t('lineHeightTighter'),
            incrementLabel: t('lineHeightLooser'),
          })),
        h(Field, { label: t('theme') },
          h('div', { className: 'ebr_swatches' },
            Object.entries(THEMES).map(([key, theme]) =>
              h('button', {
                key,
                type: 'button',
                className: 'ebr_swatch',
                style: { background: theme.swatch, color: theme.swatchText || 'inherit' },
                'aria-pressed': prefs.theme === key,
                title: t(theme.label),
                'aria-label': t(theme.label),
                onClick: () => onChange({ theme: key }),
              }, prefs.theme === key ? '✓' : '')))),
        h(Field, { label: t('width') },
          h('div', { className: 'ebr_seg' },
            WIDTHS.map((width) =>
              h('button', {
                key: width,
                type: 'button',
                'aria-pressed': prefs.width === width,
                onClick: () => onChange({ width }),
              }, t(`width${width.charAt(0).toUpperCase()}${width.slice(1)}`))))),
        h(Field, { label: t('pagedMode') },
          h('div', { className: 'ebr_seg' },
            h('button', {
              type: 'button',
              'aria-pressed': !prefs.paged,
              onClick: () => onChange({ paged: false }),
            }, t('scrollMode')),
            h('button', {
              type: 'button',
              'aria-pressed': prefs.paged,
              onClick: () => onChange({ paged: true }),
            }, t('pagedMode')))),
        h(Field, { label: t('keyScheme') },
          h('div', { className: 'ebr_seg' },
            h('button', {
              type: 'button',
              'aria-pressed': prefs.keys !== 'wasd',
              onClick: () => onChange({ keys: 'arrows' }),
            }, t('keysArrows')),
            h('button', {
              type: 'button',
              'aria-pressed': prefs.keys === 'wasd',
              onClick: () => onChange({ keys: 'wasd' }),
            }, t('keysWasd')))),
        h('div', { className: 'ebr_hint', style: { padding: '2px 0 6px' } }, t('keySchemeHint')),
        h(Field, { label: t('coverPage') },
          h('div', { className: 'ebr_seg' },
            h('button', {
              type: 'button',
              'aria-pressed': prefs.cover,
              onClick: () => onChange({ cover: true }),
            }, t('showCover')),
            h('button', {
              type: 'button',
              'aria-pressed': !prefs.cover,
              onClick: () => onChange({ cover: false }),
            }, t('hideCover')))))
    }

    function nearest(list, value) {
      let best = list[0]
      let bestDelta = Infinity
      for (const entry of list) {
        const delta = Math.abs(entry - value)
        if (delta < bestDelta) {
          best = entry
          bestDelta = delta
        }
      }
      return best
    }

    /**
     * Full-text search over the loaded book.
     *
     * Results are computed on each query change rather than on a timer: a book
     * has at most a few thousand chapters and the search is a plain substring
     * scan, so there is nothing to debounce but the typing itself.
     */
    function SearchPanel(props) {
      const { book, query, onQuery, onSelect, onClose, t } = props
      const [results, setResults] = React.useState([])
      const [searching, setSearching] = React.useState(false)

      React.useEffect(() => {
        let active = true
        setSearching(true)
        void searchBook(book, query).then((found) => {
          if (active) { setResults(found); setSearching(false) }
        }, () => {
          if (active) { setResults([]); setSearching(false) }
        })
        return () => { active = false }
      }, [book, query])

      const needle = query.trim()

      return h('div', { className: 'ebr_panel ebr_searchPanel', role: 'group', 'aria-label': t('search') },
        h('div', { className: 'ebr_row', style: { justifyContent: 'space-between' } },
          h('span', { className: 'ebr_label' }, t('search')),
          h('button', {
            type: 'button', className: 'ebr_btn', 'aria-label': t('closeSettings'),
            title: t('closeSettings'), onClick: onClose,
          }, '×')),
        h('div', { className: 'ebr_path' },
          h('input', {
            className: 'ebr_input',
            placeholder: t('searchHint'),
            'aria-label': t('search'),
            autoFocus: true,
            value: query,
            onChange: (event) => onQuery(event.target.value),
          })),
        needle === ''
          ? h('div', { className: 'ebr_tocEmpty' }, t('searchHint'))
          : searching
            ? h('div', { className: 'ebr_notice' },
                h('span', { className: 'ebr_row' }, h('span', { className: 'ebr_spin' }), t('searching')))
            : results.length === 0
              ? h('div', { className: 'ebr_tocEmpty' }, t('searchNoResults'))
            : h('div', { className: 'ebr_searchResults' },
                h('div', { className: 'ebr_label' }, t('searchCount').replace('{n}', String(results.length))),
                results.map((hit, index) =>
                  h('button', {
                    key: `${hit.chapter}:${hit.offset}:${index}`,
                    type: 'button',
                    className: 'ebr_searchRow',
                    onClick: () => onSelect(hit.chapter, hit.position),
                  },
                    h('span', { className: 'ebr_searchTitle' }, hit.title),
                    h('span', { className: 'ebr_searchExcerpt' },
                      hit.before, hit.excerpt, hit.after)))))
    }

    /**
     * An opening cover page.
     *
     * The image is loaded from the book's own archive through the same
     * asset/Blob path as inline illustrations, so it never fetches a URL. It is
     * a separate first page, dismissed by any navigation, not a chapter.
     */
    function CoverPage(props) {
      const { book, onDismiss, t } = props
      const asset = book.cover !== undefined ? book.assets?.get(book.cover) : undefined
      const [url, setUrl] = React.useState(null)

      React.useEffect(() => {
        if (asset === undefined) return undefined
        let active = true
        let created
        void asset.loadBytes().then((data) => {
          if (!active || data === undefined) return
          created = URL.createObjectURL(new Blob([data], { type: asset.type }))
          setUrl(created)
        }, () => {})
        return () => {
          active = false
          if (created !== undefined) URL.revokeObjectURL(created)
        }
      }, [asset])

      return h('div', { className: 'ebr_cover' },
        url !== null
          ? h('img', { className: 'ebr_coverImg', src: url, alt: book.title ?? '' })
          : h('div', { className: 'ebr_coverFallback' }, book.title ?? ''),
        h('div', { className: 'ebr_coverMeta' },
          h('div', { className: 'ebr_coverTitle' }, book.title ?? ''),
          book.author !== undefined ? h('div', { className: 'ebr_sub' }, book.author) : null),
        h('button', { type: 'button', className: 'ebr_btn', onClick: onDismiss }, t('startReading')))
    }

    /**
     * Bookmarks list for the current book.
     *
     * A mark stores a chapter and a fraction, never a pixel offset, so it
     * remains valid after the font or sidebar width changes. Notes are optional
     * and the whole set can be exported as Markdown.
     */
    function BookmarkPanel(props) {
      const { marks, onJump, onDelete, onExport, onClose, t } = props
      return h('div', { className: 'ebr_panel ebr_searchPanel', role: 'group', 'aria-label': t('bookmarks') },
        h('div', { className: 'ebr_row', style: { justifyContent: 'space-between' } },
          h('span', { className: 'ebr_label' }, t('bookmarks')),
          h('button', {
            type: 'button', className: 'ebr_btn', 'aria-label': t('closeSettings'),
            title: t('closeSettings'), onClick: onClose,
          }, '×')),
        marks.length === 0
          ? h('div', { className: 'ebr_tocEmpty' }, t('noBookmarks'))
          : h('div', { className: 'ebr_searchResults' },
              marks.map((mark) =>
                h('div', { key: mark.id, className: 'ebr_bookmarkRow' },
                  h('button', {
                    type: 'button', className: 'ebr_searchRow', style: { flex: '1 1 auto' },
                    onClick: () => onJump(mark),
                  },
                    h('span', { className: 'ebr_searchTitle' },
                      `${t('chapterShort').replace('{n}', String(mark.chapter + 1))} · ${Math.round(mark.fraction * 100)}%`),
                    mark.note ? h('span', { className: 'ebr_searchExcerpt' }, mark.note) : null),
                  h('button', {
                    type: 'button', className: 'ebr_btn', 'aria-label': t('deleteBookmark'),
                    title: t('deleteBookmark'), onClick: () => onDelete(mark.id),
                  }, '×')))),
        h('div', { className: 'ebr_row', style: { marginTop: 6, gap: 8 } },
          h('button', {
            type: 'button', className: 'ebr_btn', disabled: marks.length === 0,
            onClick: onExport,
          }, t('exportBookmarks'))))
    }

    /**
     * Table of contents.
     *
     * An EPUB's own TOC is preferred over the spine: it is the author's
     * structure, with real section titles and nesting, and an entry can point
     * into the middle of a chapter through an anchor. Formats without one fall
     * back to the chapter list. Parent rows with children can be collapsed, so a
     * long book stays navigable in a narrow column.
     */
    function Toc(props) {
      const { chapters, toc, activeIndex, fragment, onSelect, collapsed, onToggle, t } = props
      const navRef = React.useRef(null)
      const rows = Array.isArray(toc) && toc.length > 0
        ? toc.map((entry) => ({
            key: entry.id,
            title: entry.title,
            level: entry.level ?? 0,
            chapterIndex: entry.chapterIndex,
            fragment: entry.fragment,
            // A TOC entry whose link did not resolve to a spine chapter is
            // shown but disabled: clicking it would jump nowhere.
            usable: entry.chapterIndex >= 0 && entry.chapterIndex < chapters.length,
          }))
        : chapters.map((chapter, index) => ({
            key: chapter.id,
            title: chapter.title,
            level: 0,
            chapterIndex: index,
            fragment: '',
            usable: true,
          }))

      if (rows.length === 0) {
        return h('nav', { className: 'ebr_toc', 'aria-label': t('toc') },
          h('div', { className: 'ebr_tocEmpty' }, t('tocEmpty')))
      }

      // A collapsed parent hides only the deeper rows that follow it, which is
      // the conventional tree behaviour and needs no explicit child list.
      let hiddenUnder = -1
      const rendered = []
      // Index of the row that matches the chapter being read, or -1.
      let activeRowAt = -1
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index]
        if (hiddenUnder >= 0) {
          if (row.level > hiddenUnder) continue
          hiddenUnder = -1
        }
        const hasChildren = rows[index + 1] !== undefined && rows[index + 1].level > row.level
        const isCollapsed = hasChildren && collapsed.has(`${row.level}:${index}`)
        if (isCollapsed) hiddenUnder = row.level

        const current = row.chapterIndex === activeIndex
          && (row.fragment === '' || row.fragment === fragment)
        if (current && activeRowAt < 0) activeRowAt = rendered.length
        rendered.push(h('button', {
          key: row.key,
          type: 'button',
          className: `ebr_tocRow${current ? ' ebr_tocRow--active' : ''}${row.level > 0 ? ' ebr_tocRow--sub' : ''}`,
          title: row.title,
          'aria-current': current ? 'location' : undefined,
          // The caret marks the row being read, so the eye lands on it even
          // before the list has scrolled: a highlight alone is easy to miss in
          // a long table of contents.
          'aria-label': hasChildren
            ? `${row.title ?? ''} — ${isCollapsed ? t('tocExpand') : t('tocCollapse')}`
            : row.title,
          disabled: !row.usable,
          onClick: () => {
            if (hasChildren) onToggle(`${row.level}:${index}`)
            if (row.usable) onSelect(row.chapterIndex, row.fragment)
          },
        },
          h('span', { className: 'ebr_tocCaret', 'aria-hidden': true },
            current ? '▸' : (hasChildren ? (isCollapsed ? '▸' : '▾') : '')),
          h('span', null, row.title ?? t('chapter').replace('{n}', String(row.chapterIndex + 1)))))
      }

      // Bring the current chapter into view whenever the contents open or the
      // reader moves to another chapter. Without this a book with hundreds of
      // chapters opened at the top of the list and the active row was invisible.
      React.useEffect(() => {
        const nav = navRef.current
        if (nav === null) return
        const active = nav.querySelector('.ebr_tocRow--active')
        if (active === null) return
        // Centre it rather than merely revealing it: the surrounding titles are
        // what tell the reader where they are in the book.
        const target = active.offsetTop - (nav.clientHeight - active.offsetHeight) / 2
        nav.scrollTop = Math.max(0, target)
      }, [activeRowAt, activeIndex, fragment])

      return h('nav', { className: 'ebr_toc', 'aria-label': t('toc'), ref: navRef }, rendered)
    }

    /**
     * One chapter's rendered body.
     *
     * The sanitised fragment is inserted through a ref because React cannot
     * render a DocumentFragment. Images then load one by one: each `<img>` is
     * cleared to a quiet placeholder, and a Blob URL replaces its source as the
     * archive entry finishes inflating. Extracting every image up front would be
     * simpler and would make a photo-heavy book stall before its first word
     * appeared.
     */
    function ChapterBody(props) {
      const { chapter, assetOf, t, className } = props
      const host = React.useRef(null)

      // Depend on the chapter CONTENT, not the object identity. The parent
      // rebuilds `chapter` as a fresh object on every render, so depending on it
      // tore down and re-created the whole chapter DOM on any unrelated state
      // change — including each scroll-driven progress update.
      const chapterId = chapter?.id ?? ''
      const contentKey = typeof chapter?.text === 'string'
        ? `t:${chapter.text.length}:${chapter.text.slice(0, 32)}`
        : `h:${typeof chapter?.html === 'string' ? `${chapter.html.length}:${chapter.html.slice(0, 32)}` : ''}`

      React.useEffect(() => {
        const mount = host.current
        if (mount === null) return undefined
        mount.textContent = ''

        if (typeof chapter.text === 'string') {
          const pre = document.createElement('div')
          pre.className = 'ebr_pre'
          // One newline is a paragraph break in a text book. Chinese novels —
          // the main audience for the TXT path — put exactly one `\n` between
          // paragraphs, so splitting on a blank line would render the whole
          // chapter as one unbroken block.
          for (const paragraph of chapter.text.split(/\n+/)) {
            if (paragraph.trim() === '') continue
            const p = document.createElement('p')
            p.textContent = paragraph
            pre.appendChild(p)
          }
          mount.appendChild(pre)
          return undefined
        }

        if (typeof chapter.html !== 'string' || chapter.html.trim() === '') return undefined

        const fragment = sanitizeHtml(chapter.html, (src) => {
          const asset = assetOf?.(src)
          return asset === undefined ? undefined : asset.path
        })
        mount.appendChild(fragment)

        let cancelled = false
        const created = []
        for (const img of mount.querySelectorAll('img[data-ebr-asset]')) {
          const archivePath = img.getAttribute('data-ebr-asset')
          if (archivePath === null) continue
          img.removeAttribute('data-ebr-asset')
          const asset = assetOf?.(archivePath, true)
          if (asset === undefined) {
            img.remove()
            continue
          }
          // Keep the box, not the pixels: a late image must not reflow the text
          // the reader is already looking at.
          img.setAttribute('alt', asset.alt ?? '')
          void asset.loadBytes().then((data) => {
            if (cancelled || data === undefined) return
            // A fresh URL per mount is deliberate: bytes are cached on the
            // book, but this URL's lifetime belongs to this chapter mount.
            const url = URL.createObjectURL(new Blob([data], { type: asset.type }))
            created.push(url)
            img.setAttribute('src', url)
          }, () => {
            img.remove()
          })
        }

        return () => {
          cancelled = true
          for (const url of created) URL.revokeObjectURL(url)
        }
      }, [chapterId, contentKey])

      if (chapter.empty !== undefined) {
        return h('div', { className: 'ebr_notice' },
          h('span', { className: 'ebr_noticeTitle' }, t('emptyChapter')),
          h('span', null, chapter.empty))
      }

      return h('div', { className, ref: host })
    }

    /**
     * Chapter footer with previous/next navigation.
     *
     * Reaching the end of a chapter is exactly where a reader decides to stop
     * or continue, so the choice belongs at the end of the text rather than only
     * in the toolbar at the top. The buttons state what they lead to, and a book
     * edge is announced instead of offering a dead button.
     */
    function ChapterNav(props) {
      const { index, chapters, onGo, t } = props
      const prev = index > 0 ? chapters[index - 1] : undefined
      const next = index < chapters.length - 1 ? chapters[index + 1] : undefined
      const titleOf = (chapter, fallback) => {
        const title = typeof chapter?.title === 'string' && chapter.title.trim() !== ''
          ? chapter.title.trim()
          : undefined
        return title !== undefined && title.length > 26 ? `${title.slice(0, 26)}…` : (title ?? fallback)
      }

      return h('nav', { className: 'ebr_chapNav', 'aria-label': t('chapterNav') },
        prev !== undefined
          ? h('button', {
              type: 'button', className: 'ebr_chapBtn ebr_chapBtn--prev',
              title: prev.title ?? t('prev'),
              onClick: () => onGo(index - 1),
            },
              h('span', { className: 'ebr_chapBtnDir' }, t('prevChapterShort')),
              h('span', { className: 'ebr_chapBtnTitle' }, titleOf(prev, t('chapter').replace('{n}', String(index)))))
          : h('span', { className: 'ebr_chapEdge' }, t('startOfBook')),
        next !== undefined
          ? h('button', {
              type: 'button', className: 'ebr_chapBtn ebr_chapBtn--next',
              title: next.title ?? t('next'),
              onClick: () => onGo(index + 1),
            },
              h('span', { className: 'ebr_chapBtnDir' }, t('nextChapterShort')),
              h('span', { className: 'ebr_chapBtnTitle' }, titleOf(next, t('chapter').replace('{n}', String(index + 2)))))
          : h('span', { className: 'ebr_chapEdge' }, t('endOfBook')))
    }

    /** The whole reading surface for one file. */
    function Reader(props) {
      const { tab } = props
      const t = props.t
      const sessionId = props.sessionId
      const path = props.path

      const [state, setState] = React.useState({ status: 'loading' })
      // The rendered chapter's content, loaded on demand for lazy formats.
      // Formats with all chapters in memory simply resolve immediately.
      const [loaded, setLoaded] = React.useState(null)
      const [prefs, setPrefs] = React.useState(readPrefs)
      const [showSettings, setShowSettings] = React.useState(false)
      const [showToc, setShowToc] = React.useState(prefs.toc)
      const [index, setIndex] = React.useState(0)
      // A TOC entry may point into the middle of a chapter. The id of the
      // element to land on is kept separately from the chapter index, so a
      // later click on the same chapter still lands on the right section.
      const [fragment, setFragment] = React.useState('')
      // A search hit lands at a position given as a fraction of the chapter,
      // not an element id. It is consumed by the landing effect and then reset.
      const [pendingFraction, setPendingFraction] = React.useState(undefined)
      const [collapsedToc, setCollapsedToc] = React.useState(() => new Set())
      const [attempt, setAttempt] = React.useState(0)
      const [showLibrary, setShowLibrary] = React.useState(false)
      const [showSearch, setShowSearch] = React.useState(false)
      const [showBookmarks, setShowBookmarks] = React.useState(false)
      const [bookmarks, setBookmarks] = React.useState(readBookmarks)
      // The cover is shown once per book open, never on a resume.
      const [showCover, setShowCover] = React.useState(false)
      const [searchQuery, setSearchQuery] = React.useState('')
      // The fraction of the current chapter scrolled through, 0..1. It is a
      // state rather than a ref because the progress bar renders it.
      const [fraction, setFraction] = React.useState(0)

      const pageRef = React.useRef(null)
      // True only while a restore/anchor jump is setting scrollTop. The scroll
      // event that follows must not overwrite the fraction we just restored.
      const restoringScroll = React.useRef(false)
      // Blob URLs the PDF "open externally" action handed the browser. They are
      // revoked when the reader unmounts, not on click, because the new tab may
      // take a moment to start fetching.
      const objectUrls = React.useRef([])
      React.useEffect(() => () => {
        for (const url of objectUrls.current) URL.revokeObjectURL(url)
        objectUrls.current = []
      }, [])

      React.useEffect(() => {
        writePrefs(prefs)
      }, [prefs])

      // Each load owns one AbortController: a newer attempt, a tab switch, or the
      // tab ending must retire the read rather than race it into the view.
      React.useEffect(() => {
        const controller = new AbortController()
        const lifetime = tab?.signal === undefined
          ? controller
          : { signal: AbortSignal.any([controller.signal, tab.signal]), abort: () => controller.abort() }
        setState({ status: 'loading' })
        setIndex(0)

        void (async () => {
          try {
            // Fetch the shared shelf in parallel with the book bytes: a resume
            // position written in another conversation lives on the host, and
            // must be mirrored before readProgress below.
            const shelfPromise = fetchShelf(lifetime.signal).catch(() => undefined)
            const bytes = await fetchBook(sessionId, path, lifetime.signal)
            if (lifetime.signal.aborted) return
            const shelf = await shelfPromise
            if (lifetime.signal.aborted) return
            applyShelf(shelf)
            // Opening any book puts it on the shared shelf, even from a chat
            // link or a path typed on the spot.
            addToShelf(path)
            const book = await parseBook(bytes, path)
            if (lifetime.signal.aborted) return
            if (book.drm === true) {
              setState({ status: 'error', error: t('drm') })
              return
            }
            // Resume where this book was last read. A stale chapter index —
            // the file was edited since — is ignored rather than clamped, so
            // the reader never lands in the wrong section silently.
            const saved = readProgress(path)
            if (saved !== undefined && saved.chapter < book.chapters.length) {
              setIndex(saved.chapter)
              setFraction(saved.fraction)
              setFragment('')
              setShowCover(false)
            } else {
              setIndex(0)
              setFraction(0)
              setShowCover(prefs.cover && book.cover !== undefined)
            }
            setState({ status: 'ready', book })
          } catch (error) {
            if (lifetime.signal.aborted) return
            // The fetch attaches the host's machine code to the message; the
            // limit rides along when the host refused an oversized file.
            const code = error?.message ?? String(error)
            setState({ status: 'error', error: explainFailure(t, code, error?.limit) })
          }
        })()

        return () => {
          controller.abort()
        }
      }, [sessionId, path, attempt, t])

      // Blob URLs live inside each chapter body and are revoked by its cleanup,
      // so nothing accumulates across chapters.
      const book = state.status === 'ready' ? state.book : null
      const chapters = book?.chapters ?? []
      const chapter = chapters[index]

      // Materialise the current chapter. EPUB keeps its XHTML compressed in
      // the archive until this point; every other format already holds the
      // content, so this is a single synchronous step for them.
      React.useEffect(() => {
        if (book === null || chapter === undefined) {
          setLoaded(null)
          return undefined
        }
        let active = true
        setLoaded(null)
        if (typeof book.loadChapter === 'function') {
          void book.loadChapter(index).then((content) => {
            if (active) setLoaded(content)
          }, () => {
            if (active) setLoaded({})
          })
        } else {
          // Already-in-memory formats: chapters carry html/text themselves.
          setLoaded({ html: chapter.html, text: chapter.text })
        }
        return () => { active = false }
      }, [book, index])

      /**
       * Resolve a chapter's `src` to an asset.
       *
       * Called twice per image: once during sanitising with the raw reference,
       * to learn the archive path, and once with that path to get the loader.
       */
      const assetOf = React.useCallback((reference, isArchivePath) => {
        if (book === null || book.assets === undefined) return undefined
        if (isArchivePath === true) return book.assets.get(reference)
        const raw = String(reference ?? '')
        // A remote or data image is refused: a book must not be able to report
        // what is being read to a third party.
        if (/^(?:[a-z]+:|\/\/)/i.test(raw)) return undefined
        const base = chapter?.archivePath
        if (base === undefined) return undefined
        const resolved = resolveArchivePath(archiveDirOf(base), raw)
        return book.assets.get(resolved.path)
      }, [book, chapter])

      // Landing on a chapter: no anchor means the top, and that is also what a
      // plain next/prev press wants. A TOC entry with a fragment lands on the
      // matching element instead, which is why the anchor is applied in the
      // same effect that observes the chapter change.
      React.useEffect(() => {
        const page = pageRef.current
        if (page === null || state.status !== 'ready') return undefined

        restoringScroll.current = true
        if (fragment !== '') {
          // The chapter body is written imperatively in ChapterBody's effect.
          // Effects on the parent run after those on the child, so by the time
          // this runs the fragment's element is already in the document.
          const target = page.querySelector(`[id=${CSS.escape(fragment)}], [name=${CSS.escape(fragment)}]`)
          if (target !== null) {
            page.scrollTop = Math.max(0, target.offsetTop - page.offsetTop - 12)
          }
        } else {
          // A saved fraction is relative to the scrollable height, which is why
          // it survives a font-size or width change. A search hit supplies its
          // own fraction; otherwise the remembered one is used.
          const range = page.scrollHeight - page.clientHeight
          const target = pendingFraction !== undefined ? pendingFraction : fraction
          page.scrollTop = range > 0 ? range * target : 0
          if (pendingFraction !== undefined) setPendingFraction(undefined)
        }
        // Browsers dispatch the scroll event asynchronously, after this effect
        // returns. Clear the flag on the next frame rather than immediately.
        const handle = requestAnimationFrame(() => { restoringScroll.current = false })
        return () => cancelAnimationFrame(handle)
      }, [index, fragment, state.status, pendingFraction])

      const go = React.useCallback((next, nextFragment = '') => {
        setIndex((current) => clamp(next, 0, Math.max(0, chapters.length - 1)))
        setFragment(nextFragment)
      }, [chapters.length])

      /**
       * Move one chapter forward or back. The toolbar arrows and the
       * end-of-chapter buttons use this, as do Left/Right: a chapter is a
       * discrete unit, so jumping straight to the next one is unambiguous.
       */
      const turnPage = React.useCallback((direction) => {
        go(index + direction)
      }, [index, go])

      /**
       * Scroll one screenful inside the current chapter. Up/Down and
       * PageUp/PageDown use this instead of turning chapters: the pointer is
       * usually inside the sidebar while reading, and a scroll gesture should
       * move text, not silently jump to a different chapter.
       *
       * At the top/bottom of a chapter it stays put rather than chaining into
       * the next one; use Left/Right or the on-screen buttons for that.
       */
      /**
       * Scroll inside the chapter.
       *
       * `unit` is 'step' for arrow keys (about one wheel notch, so holding the
       * key repeats smoothly) and 'screen' for PageUp/PageDown (a deliberate
       * whole-screen jump). Keeping arrows small is what makes keyboard scrolling
       * feel like the wheel instead of a series of page flips.
       */
      const scrollBy = React.useCallback((direction, unit = 'step') => {
        const page = pageRef.current
        if (page === null) return
        const step = unit === 'screen'
          ? Math.max(120, page.clientHeight - 48)
          : 100
        const max = page.scrollHeight - page.clientHeight
        page.scrollTop = clamp(page.scrollTop + direction * step, 0, Math.max(0, max))
      }, [])

      // Track how far through the chapter the reader is, and remember it. A
      // scroll event fires often, but the state write is cheap and the storage
      // write is throttled by comparing the rounded value.
      React.useEffect(() => {
        const page = pageRef.current
        if (page === null || state.status !== 'ready') return undefined
        let lastWritten = -1
        // Only push state when the visible percentage actually changes. A
        // `setFraction` on every scroll event re-rendered the parent, which
        // rebuilt the whole chapter DOM (thousands of <p> for a novel) and made
        // wheel scrolling lurch and overshoot.
        let lastPercent = -1
        const onScroll = () => {
          if (restoringScroll.current) return
          const range = page.scrollHeight - page.clientHeight
          const next = range > 0 ? clamp(page.scrollTop / range, 0, 1) : 0
          const percent = Math.round(next * 100)
          if (percent !== lastPercent) {
            lastPercent = percent
            setFraction(next)
          }
          const rounded = Math.round(next * 100) / 100
          if (rounded !== lastWritten) {
            lastWritten = rounded
            writeProgress(path, index, rounded)
          }
        }
        page.addEventListener('scroll', onScroll, { passive: true })

        // Normalise oversized wheel deltas. Some mice/touchpads report huge
        // line-mode or page-mode deltas; left alone, one notch jumps a whole
        // screen and the reader feels uncontrollable in a narrow sidebar.
        // Cancel the native scroll and apply a bounded pixel step ourselves.
        // Own the wheel entirely.
        //
        // `overscroll-behavior: contain` is not enough here: when the reader sits
        // at its top or bottom edge, Chromium still lets the wheel drive DSH's
        // outer sidebar, so the whole panel slides while the book stays put —
        // which reads as "scrolls too fast / cannot get back". Cancelling every
        // wheel over the page and applying the delta ourselves keeps the gesture
        // inside the book. Modifier keys are left alone so ctrl+wheel zoom and
        // shift+wheel horizontal scrolling keep working.
        const onWheel = (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return
          let delta = event.deltaY
          if (event.deltaMode === 1) delta *= 18                      // lines -> px
          else if (event.deltaMode === 2) delta *= page.clientHeight  // pages -> px
          if (!Number.isFinite(delta) || delta === 0) return

          const max = page.scrollHeight - page.clientHeight
          const atTop = page.scrollTop <= 0
          const atBottom = page.scrollTop >= max - 1

          // Clamp one notch so a hyper-sensitive wheel cannot jump a screen.
          const step = clamp(delta, -120, 120)
          // Both are needed: preventDefault stops the browser's own scroll for
          // this target, stopPropagation keeps the event from reaching DSH's
          // sidebar, whose wheel handling would otherwise move the whole panel
          // once this reader is at its edge.
          event.preventDefault()
          event.stopPropagation()
          // Stay put at the edges instead of chaining out to the sidebar.
          if ((atTop && step < 0) || (atBottom && step > 0)) return
          page.scrollTop = clamp(page.scrollTop + step, 0, Math.max(0, max))
        }
        page.addEventListener('wheel', onWheel, { passive: false })
        return () => {
          page.removeEventListener('scroll', onScroll)
          page.removeEventListener('wheel', onWheel)
        }
      }, [index, path, state.status])

      // Changing chapter is itself a position worth remembering, even when the
      // new chapter is shorter than the viewport and never fires a scroll.
      // `fraction` here is the value restored for this chapter, so writing it
      // does not undo a resume.
      React.useEffect(() => {
        if (state.status === 'ready' && book !== null) writeProgress(path, index, fraction)
      }, [index, path, state.status])

      const theme = THEMES[prefs.theme] ?? THEMES.auto
      const surfaceStyle = theme.bg === 'transparent'
        ? {}
        : { background: theme.bg, color: theme.fg, borderRadius: 10 }
      const readStyle = {
        '--ebr-font-size': `${prefs.fontSize}px`,
        '--ebr-line-height': String(prefs.lineHeight),
        // `host` leaves font-family untouched so the host's own choice wins.
        fontFamily: FONTS[prefs.font] ?? FONTS.host,
      }
      const isPdf = book !== null && book.format === 'pdf'

      const head = h('div', { className: 'ebr_head' },
        h('span', { className: 'ebr_title', title: path },
          book?.title ?? titleOfPath(path),
          book?.author !== undefined ? h('span', { className: 'ebr_sub' }, ` · ${book.author}`) : null),
        h('div', { className: 'ebr_tools' },
          // The table of contents and the reading settings describe reflowed
          // text. A PDF keeps its own layout, so offering them there would be a
          // control that does nothing.
          isPdf ? null : h('button', {
            type: 'button', className: 'ebr_btn', title: t('tocToggle'), 'aria-label': t('toc'),
            'aria-pressed': showToc,
            onClick: () => {
              const next = !showToc
              setShowToc(next)
              setPrefs((current) => ({ ...current, toc: next }))
            },
          }, h(TocIcon)),
          isPdf ? null : h('button', {
            type: 'button', className: 'ebr_btn', title: t('search'), 'aria-label': t('search'),
            'aria-pressed': showSearch,
            onClick: () => setShowSearch((current) => !current),
          }, h(SearchIcon)),
          isPdf ? null : h('button', {
            type: 'button', className: 'ebr_btn', title: t('addBookmark'), 'aria-label': t('addBookmark'),
            onClick: () => {
              const mark = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                path,
                bookTitle: book?.title ?? titleOfPath(path),
                chapter: index,
                fraction: Math.round(fraction * 1000) / 1000,
                note: '',
                createdAt: Date.now(),
              }
              writeBookmark(mark)
              setBookmarks(readBookmarks())
            },
          }, h(BookmarkIcon)),
          isPdf ? null : h('button', {
            type: 'button', className: 'ebr_btn', title: t('bookmarks'), 'aria-label': t('bookmarks'),
            'aria-pressed': showBookmarks,
            onClick: () => {
              setBookmarks(readBookmarks())
              setShowBookmarks((current) => !current)
            },
          }, h(BookmarkIcon, { filled: true })),
          isPdf ? null : h('button', {
            type: 'button', className: 'ebr_btn', title: t('settings'), 'aria-label': t('settings'),
            'aria-pressed': showSettings,
            onClick: () => setShowSettings((current) => !current),
          }, h(GearIcon)),
          // The bookshelf is always available: it is the way out of a book that
          // cannot be read, which is exactly when a user needs it.
          h('button', {
            type: 'button', className: 'ebr_btn', title: t('library'), 'aria-label': t('library'),
            'aria-pressed': showLibrary,
            onClick: () => setShowLibrary((current) => !current),
          }, h(LibraryIcon)),
          h('button', {
            type: 'button', className: 'ebr_btn', title: t('prev'), 'aria-label': t('prev'),
            disabled: !isPdf && (index <= 0 || showLibrary), onClick: () => turnPage(-1),
          }, h(ChevronIcon, { dir: 'left' })),
          h('button', {
            type: 'button', className: 'ebr_btn', title: t('next'), 'aria-label': t('next'),
            disabled: !isPdf && (index >= chapters.length - 1 || showLibrary), onClick: () => turnPage(1),
          }, h(ChevronIcon)),
          h('button', {
            type: 'button', className: 'ebr_btn', title: t('reload'), 'aria-label': t('reload'),
            onClick: () => setAttempt((current) => current + 1),
          }, h(RefreshIcon))))

      // The bookshelf wins over every reading state, including failure: an
      // unreadable book must not leave the reader with only a Retry button,
      // because the fix for a broken book is usually a different book.
      let body
      if (showLibrary) {
        body = h(LibraryPage, {
          t,
          sessionId,
          onOpenResource: (address) => {
            setShowLibrary(false)
            props.onOpenResource?.(address)
          },
        })
      } else if (state.status === 'loading') {
        body = h('div', { className: 'ebr_notice' },
          h('span', { className: 'ebr_row' }, h('span', { className: 'ebr_spin' }), t('loading')))
      } else if (state.status === 'error') {
        body = h('div', { className: 'ebr_notice' },
          h('span', { className: 'ebr_noticeTitle ebr_error' }, t('loadFailed')),
          h('span', null, state.error),
          h('div', { className: 'ebr_row', style: { gap: 8, marginTop: 4 } },
            h('button', {
              type: 'button', className: 'ebr_btn',
              onClick: () => setAttempt((current) => current + 1),
            }, t('retry')),
            h('button', {
              type: 'button', className: 'ebr_btn',
              onClick: () => setShowLibrary(true),
            }, t('openFile'))))
      } else if (book !== null && book.format === 'pdf') {
        // A PDF is shown inline through the platform viewer, which keeps the
        // page in the sidebar instead of sending the reader to a second tab for
        // something they already opened here.
        body = h('div', { className: 'ebr_main' },
          h(PdfFrame, { t, bytes: book.pdfBytes, registerUrl: (url) => objectUrls.current.push(url) }))
      } else if (book !== null && showCover && book.cover !== undefined) {
        body = h(CoverPage, { book, t, onDismiss: () => setShowCover(false) })
      } else {
        body = h('div', { className: 'ebr_main' },
          showToc ? h(Toc, {
            chapters,
            toc: book?.toc,
            activeIndex: index,
            fragment,
            collapsed: collapsedToc,
            onToggle: (key) => setCollapsedToc((current) => {
              const next = new Set(current)
              if (next.has(key)) next.delete(key)
              else next.add(key)
              return next
            }),
            onSelect: go,
            t,
          }) : null,
          h('div', { className: 'ebr_page', ref: pageRef },
            h('div', {
              className: `ebr_pageInner ebr_pageInner--${prefs.width}`,
              style: { ...surfaceStyle, ...readStyle },
            },
            loaded === null
              ? h('div', { className: 'ebr_notice' },
                  h('span', { className: 'ebr_row' }, h('span', { className: 'ebr_spin' }), t('loading')))
              : h(ChapterBody, {
                  chapter: chapter === undefined
                    ? { id: 'none', empty: '' }
                    : { ...chapter, html: loaded.html, text: loaded.text },
                  assetOf,
                  t,
                  className: 'ebr_read',
                }),
            // Previous/next sit at the end of the prose: that is where the
            // reader is when they finish a chapter.
            chapter === undefined
              ? null
              : h(ChapterNav, {
                  index,
                  chapters,
                  onGo: (target) => { setFragment(''); setPendingFraction(0); go(target) },
                  t,
                }))))
      }

      // The progress rail belongs between the header and the page: it is part
      // of reading, not of the library or an error, so it is omitted there.
      const progressRail = state.status === 'ready' && book !== null && !showLibrary && !isPdf
        ? h('div', { className: 'ebr_progress', 'aria-label': t('readingProgress') },
            h('div', {
              className: 'ebr_progressTrack',
              role: 'progressbar',
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              'aria-valuenow': Math.round(fraction * 100),
            }, h('span', {
              className: 'ebr_progressFill',
              style: { width: `${Math.round(fraction * 100)}%` },
            })),
            h('span', { className: 'ebr_progressText' },
              `${t('chapterShort').replace('{n}', String(index + 1))} / ${chapters.length} · ${Math.round(fraction * 100)}%`))
        : null

      // Keyboard navigation is scoped to the reader: a key is handled only
      // when focus is inside it, so typing in DSH's composer is unaffected.
      const onKeyDown = (event) => {
        if (event?.key === 'Escape') {
          if (showSettings) setShowSettings(false)
          else if (showSearch) setShowSearch(false)
          else if (showBookmarks) setShowBookmarks(false)
          else if (showToc) setShowToc(false)
          else return
          event.preventDefault?.()
          return
        }
        if (showLibrary || showSettings || showSearch || showBookmarks || state.status !== 'ready') return
        const typing = event?.target?.tagName === 'INPUT' || event?.target?.tagName === 'TEXTAREA'
        if (typing) return
        // Page keys always scroll a whole screen regardless of the chosen
        // scheme; the four-direction scheme is what the user picked.
        if (event?.key === 'PageUp') {
          event.preventDefault?.()
          scrollBy(-1, 'screen')
          return
        }
        if (event?.key === 'PageDown') {
          event.preventDefault?.()
          scrollBy(1, 'screen')
          return
        }

        // Resolve the four directions from the selected scheme. The on-screen
        // arrows and the numeric keypad keep working in both schemes.
        const wasd = prefs.keys === 'wasd'
        const key = String(event?.key ?? '')
        let direction
        if (!wasd) {
          // Arrow scheme. Numeric-keypad arrows report the same key names.
          if (key === 'ArrowUp') direction = 'up'
          else if (key === 'ArrowDown') direction = 'down'
          else if (key === 'ArrowLeft') direction = 'left'
          else if (key === 'ArrowRight') direction = 'right'
        } else {
          // WASD scheme, case-insensitive.
          const lower = key.toLowerCase()
          if (lower === 'w') direction = 'up'
          else if (lower === 's') direction = 'down'
          else if (lower === 'a') direction = 'left'
          else if (lower === 'd') direction = 'right'
        }
        // Numeric keypad always keeps its meaning, even in WASD mode.
        if (direction === undefined && wasd) {
          if (key === 'ArrowUp') direction = 'up'
          else if (key === 'ArrowDown') direction = 'down'
          else if (key === 'ArrowLeft') direction = 'left'
          else if (key === 'ArrowRight') direction = 'right'
        }
        if (direction !== undefined) {
          event.preventDefault?.()
          if (direction === 'up') scrollBy(-1, 'step')
          else if (direction === 'down') scrollBy(1, 'step')
          else if (direction === 'left') turnPage(-1)
          else if (direction === 'right') turnPage(1)
          return
        }
        if (event?.key === ' ' && !isPdf) {
          event.preventDefault?.()
          scrollBy(event.shiftKey ? -1 : 1, 'step')
        }
      }

      return h('div', {
        className: 'ebr',
        tabIndex: -1,
        onKeyDown,
      },
        head,
        progressRail,
        showSettings
          ? h(Settings, {
              prefs,
              t,
              onChange: (patch) => setPrefs((current) => ({ ...current, ...patch })),
              onClose: () => setShowSettings(false),
            })
          : null,
        showSearch && book !== null
          ? h(SearchPanel, {
              book,
              query: searchQuery,
              t,
              onQuery: setSearchQuery,
              onClose: () => setShowSearch(false),
              onSelect: (chapter, position) => {
                setShowSearch(false)
                setFragment('')
                setPendingFraction(position)
                setIndex(chapter)
              },
            })
          : null,
        showBookmarks && book !== null
          ? h(BookmarkPanel, {
              marks: bookmarks.filter((mark) => mark.path === path),
              t,
              onClose: () => setShowBookmarks(false),
              onJump: (mark) => {
                setShowBookmarks(false)
                setShowLibrary(false)
                setFragment('')
                setPendingFraction(mark.fraction)
                setIndex(mark.chapter)
              },
              onDelete: (id) => {
                removeBookmark(id)
                setBookmarks(readBookmarks())
              },
              onExport: () => {
                const text = exportBookmarks(bookmarks, t)
                const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                objectUrls.current.push(url)
                const a = document.createElement('a')
                a.href = url
                a.download = 'ebook-bookmarks.md'
                document.body.appendChild(a)
                a.click()
                a.remove()
              },
            })
          : null,
        body)
    }

    /**
     * A PDF page, rendered by the browser's own viewer.
     *
     * The bytes are handed over as a Blob URL rather than a `data:` URL: a large
     * book would otherwise inflate by a third and blow past the URL length the
     * same document already fits inside. The Blob URL is revoked on unmount, and
     * also registered with the reader so quitting mid-load does not leak it.
     */
    function PdfFrame(props) {
      const { t, bytes, registerUrl } = props
      const [url, setUrl] = React.useState(null)

      React.useEffect(() => {
        const created = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        registerUrl?.(created)
        setUrl(created)
        return () => URL.revokeObjectURL(created)
      }, [bytes, registerUrl])

      // A PDF that refuses to render (an encrypted book, a corrupt file) shows
      // the browser's own error inside the frame; offering the raw file is the
      // only recourse the sidebar can add.
      return h('div', { className: 'ebr_main', style: { flexDirection: 'column', gap: 6, padding: 6 } },
        h('span', { className: 'ebr_sub', style: { padding: '0 4px' } }, t('pdfNote')),
        url === null
          ? null
          : h('iframe', {
              className: 'ebr_pdf',
              src: `${url}#view=FitH`,
              title: t('guide.title'),
              // The viewer needs its own script context; the PDF bytes are the
              // only thing it may load.
              sandbox: 'allow-scripts allow-same-origin',
            }))
    }

    /**
     * The opened entry point: an address, or nothing yet.
     *
     * An `absolute` address carries no session, and the host route reads such a
     * path without one. The row's own session still names the workspace the
     * library would scan, so a book opened that way keeps the bookshelf usable.
     */
    function EbookTab(props) {
      const { useTabInfo, t, sessionId, onOpenResource } = props
      const info = useTabInfo()
      const parsed = parseFileAddress(info?.tab?.contentId)

      if (parsed !== undefined) {
        return h(Reader, {
          t,
          // An absolute address has no session of its own; the route accepts an
          // empty one for a fully absolute path.
          sessionId: parsed.scope === 'session' ? parsed.sessionId : (sessionId ?? ''),
          path: parsed.path,
          absolute: parsed.scope !== 'session',
          tab: info?.tab,
          onOpenResource,
        })
      }

      return h(LibraryPage, { t, sessionId, onOpenResource })
    }

    /** The page shown when the type is opened without a book. */
    function LibraryPage(props) {
      const { t, sessionId, onOpenResource } = props
      const [shelf, setShelf] = React.useState(() => ({ books: shelfBooks }))
      const [workspace, setWorkspace] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [typed, setTyped] = React.useState('')
      const [filter, setFilter] = React.useState('')
      const [sort, setSort] = React.useState('recent')
      const [picking, setPicking] = React.useState(false)

      // Fetch the shared shelf on mount. This is the same document in every
      // conversation and every workspace, so a book added here is visible
      // everywhere, and the resume position follows the reader.
      React.useEffect(() => {
        const controller = new AbortController()
        void fetchShelf(controller.signal).then((found) => {
          if (controller.signal.aborted) return
          applyShelf(found)
          setShelf(found)
        }, (cause) => {
          if (!controller.signal.aborted) setError(cause?.message ?? String(cause))
        })
        return () => controller.abort()
      }, [])

      // The workspace scan is now secondary: it only fills the "add" row.
      React.useEffect(() => {
        const controller = new AbortController()
        void fetchLibrary(sessionId, controller.signal).then((found) => {
          if (!controller.signal.aborted) setWorkspace(found)
        }, () => {
          if (!controller.signal.aborted) setWorkspace([])
        })
        return () => controller.abort()
      }, [sessionId])

      const open = (path) => onOpenResource?.(fileAddressFor(sessionId, path))

      const progress = readProgressTable()
      const needle = filter.trim().toLowerCase()

      // Shared shelf rows, newest-read first.
      const shelfRows = Object.values(shelf.books ?? {})
        .filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.path === 'string')
        .filter((entry) => needle === '' || entry.name.toLowerCase().includes(needle))
        .slice()
        .sort((left, right) => {
          if (sort === 'name') return left.name.localeCompare(right.name)
          const a = progress[left.path]?.updatedAt ?? 0
          const b = progress[right.path]?.updatedAt ?? 0
          if (a !== b) return b - a
          return (left.addedAt ?? 0) - (right.addedAt ?? 0)
        })

      // Workspace books that are not on the shelf are offered as one-click adds.
      const onShelf = new Set(Object.keys(shelf.books ?? {}))
      const addRows = (workspace ?? [])
        .filter((entry) => !onShelf.has(entry.path))
        .filter((entry) => needle === '' || entry.name.toLowerCase().includes(needle))
        .slice(0, 12)

      const add = (path, shouldOpen = true) => {
        const key = String(path).trim()
        if (key === '') return
        addToShelf(key)
        setShelf((current) => ({
          books: { ...(current.books ?? {}), [key]: { path: key, name: basenameOf(key) || key, addedAt: Date.now() } },
          progress: current.progress ?? {},
        }))
        setTyped('')
        // Opening immediately makes the shelf feel like a real bookshelf.
        if (shouldOpen) open(key)
      }

      // The primary way to add a book: open the OS file chooser on the host,
      // then put every chosen file on the shelf. No typing needed.
      const pick = async () => {
        if (picking) return
        setPicking(true)
        setError(null)
        try {
          const paths = await pickBooks()
          for (const path of paths) add(path, paths.length === 1)
        } catch (cause) {
          setError(cause?.message ?? String(cause))
        } finally {
          setPicking(false)
        }
      }

      return h('div', { className: 'ebr' },
        h('div', { className: 'ebr_head' },
          h('span', { className: 'ebr_title' }, h(BookIcon, { size: 14 }), ' ', t('shelf'))),
        h('div', { className: 'ebr_hint' }, t('shelfHint')),
        h('div', { className: 'ebr_lib' },
          h('button', {
            type: 'button', className: 'ebr_addBtn',
            disabled: picking,
            title: t('addBooks'), 'aria-label': t('addBooks'),
            onClick: () => void pick(),
          }, picking
            ? h('span', { className: 'ebr_row' }, h('span', { className: 'ebr_spin' }), ' ', t('addBooks'))
            : `+ ${t('addBooks')}`),
          h('div', { className: 'ebr_path' },
            h('input', {
              className: 'ebr_input',
              placeholder: t('addPathPrompt'),
              'aria-label': t('addToShelf'),
              value: typed,
              onChange: (event) => setTyped(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && typed.trim() !== '') add(typed.trim())
              },
            }),
            h('button', {
              type: 'button', className: 'ebr_btn',
              disabled: typed.trim() === '',
              title: t('addToShelf'), 'aria-label': t('addToShelf'),
              onClick: () => add(typed.trim()),
            }, '+')),
          h('div', { className: 'ebr_path', style: { marginTop: 6 } },
            h('input', {
              className: 'ebr_input',
              placeholder: t('libraryFilterHint'),
              'aria-label': t('libraryFilter'),
              value: filter,
              onChange: (event) => setFilter(event.target.value),
            }),
            h('button', {
              type: 'button', className: 'ebr_btn',
              title: sort === 'recent' ? t('sortRecent') : t('sortName'),
              'aria-label': t('sortToggle'),
              onClick: () => setSort((current) => current === 'recent' ? 'name' : 'recent'),
            }, sort === 'recent' ? '🕘' : 'A⅍')),
          error !== null ? h('div', { className: 'ebr_notice ebr_error' }, error) : null,
          shelfRows.length === 0
            ? h('div', { className: 'ebr_tocEmpty' }, t('shelfEmpty'))
            : shelfRows.map((entry) => {
                const saved = progress[entry.path]
                const chapterText = saved !== undefined
                  ? `${t('chapterShort').replace('{n}', String(saved.chapter + 1))} · ${Math.round((saved.fraction ?? 0) * 100)}%`
                  : null
                return h('div', { key: entry.path, className: 'ebr_shelfRow' },
                  h('button', {
                    type: 'button', className: 'ebr_libRow',
                    title: entry.path,
                    onClick: () => open(entry.path),
                  },
                    h('span', { className: 'ebr_libName' }, entry.name),
                    chapterText !== null ? h('span', { className: 'ebr_libKind' }, chapterText) : null,
                    h('span', { className: 'ebr_libKind' }, PARSE_SUFFIXES[suffixOf(entry.name)] ?? '')),
                  // Every book carries its own delete button — no toggle mode.
                  h('button', {
                    type: 'button', className: 'ebr_btn ebr_delBtn',
                    title: t('removeFromShelf'), 'aria-label': `${t('removeFromShelf')} ${entry.name}`,
                    onClick: () => {
                      removeFromShelf(entry.path)
                      setShelf((current) => {
                        const books = { ...(current.books ?? {}) }
                        delete books[entry.path]
                        return { books, progress: current.progress ?? {} }
                      })
                    },
                  }, '✕'))
              }),
          addRows.length > 0
            ? h('div', { className: 'ebr_tocEmpty', style: { marginTop: 8 } }, t('workspaceBooks'))
            : null,
          addRows.map((entry) => h('button', {
            key: `add:${entry.path}`, type: 'button', className: 'ebr_libRow',
            title: entry.path,
            onClick: () => add(entry.path),
          },
            h('span', { className: 'ebr_libName' }, `+ ${entry.name}`),
            h('span', { className: 'ebr_libKind' }, PARSE_SUFFIXES[suffixOf(entry.name)] ?? '')))))
    }

    /** The chip title: the file's own name, so two books never look identical. */
    function EbookTitle(props) {
      const info = props.useTabInfo()
      const parsed = parseFileAddress(info?.tab?.contentId)
      const name = parsed !== undefined ? titleOfPath(parsed.path) : props.t('guide.title')
      return h('span', { className: 'ebr_row', style: { gap: 5, minWidth: 0 } },
        h(BookIcon, { size: 13 }),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name))
    }

    /* ------------------------------------------------------------ apply */

    /**
     * Whether this type should take a file link over from the shipped viewers.
     *
     * Claiming is by suffix only: reading the head of every file link to sniff
     * it would make the sidebar issue a request for every `.png` a chat happens
     * to reference. The parser sniffs again once it has the bytes, so a renamed
     * book still opens correctly once it has been claimed.
     */
    function canOpen(address) {
      const parsed = parseFileAddress(address)
      if (parsed === undefined) return false
      return suffixOf(parsed.path) in CLAIM_SUFFIXES
    }

    function apply(ctx) {
      const boundT = (() => {
        try {
          const bind = ctx.locale?.bind
          if (typeof bind === 'function') return bind.call(ctx.locale, NS)
        } catch {
          // Fall through to the built-in dictionary.
        }
        return (key) => zh[key] ?? en[key] ?? key
      })()

      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-dsh-plugin', NS)
        style.textContent = css
        document.head.appendChild(style)
        return () => {
          style.remove()
        }
      }, `${NS}: styles`)

      ctx.effect(() => {
        if (typeof ctx.locale?.register !== 'function') return undefined
        return ctx.locale.register(NS, { zh, en })
      }, `${NS}: dictionaries`)

      // Stage one: the type itself.
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: ID,
        kind: KIND,
        // A reader opens one book per tab; two panes may show two books.
        patterns: PATTERNS,
        // `extension` outranks the shipped viewers, which is what lets a book
        // link open here instead of in the plain-text preview.
        priority: 'extension',
        canOpen,
        title: (address) => {
          const parsed = parseFileAddress(address)
          return parsed !== undefined ? titleOfPath(parsed.path) : boundT('guide.title')
        },
        guide: [{
          id: 'ebook',
          order: 30,
          title: () => boundT('guide.title'),
          description: () => boundT('guide.description'),
          icon: BookIcon,
        }],
      }), `${NS}: tab type`)

      // Stage two: the body and the chip title, under the same id.
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: ID,
        locale: NS,
        inject: (sessionId) => ({
          sessionId,
          t: boundT,
          onOpenResource: (address) => {
            try {
              ctx.sidebarRight.openResource(address)
            } catch (error) {
              console.error('[dsh-ebook-reader] could not open', address, error)
            }
          },
        }),
      }, EbookTab)), `${NS}: tab body`)

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: ID,
        locale: NS,
        inject: () => ({ t: boundT }),
      }, EbookTitle)), `${NS}: tab title`)
    }

    return { inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'], apply }
  },
})
