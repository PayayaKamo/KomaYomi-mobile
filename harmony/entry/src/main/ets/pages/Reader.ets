import { Artwork } from './Artwork'
import { Bookmark, Chapter, Lane, Note, Page, Position, langName, pageLanes, stepPanel } from '../generated/lib/harmonyBook'

@Component
export struct Reader {
  @Require chapter: Chapter = { volume: '', title: '', languages: [], pages: [] }
  @Require start: Bookmark = { chapter: 0, page: 0, panel: -1, language: '' }
  @Link showingNotes: boolean
  onExit: () => void = () => {}
  onProgress: (mark: Bookmark) => void = () => {}
  @State page: number = 0
  @State panel: number = -1
  @State language: string = ''
  @State focusNote: string = ''

  aboutToAppear(): void {
    this.page = this.start.page
    this.panel = this.start.panel
    this.language = this.start.language
  }

  private save(): void {
    this.onProgress({ chapter: this.start.chapter, page: this.page, panel: this.panel, language: this.language })
  }

  private current(): Page {
    return this.chapter.pages[this.page]
  }

  private move(target: Position | null): void {
    if (!target || !this.chapter.pages[target.page]) return
    this.page = target.page
    this.panel = target.panel
    this.save()
  }

  private panelTarget(delta: number): Position | null {
    return stepPanel(this.chapter, this.page, this.panel, delta)
  }

  private notes(): Note[] {
    const all = this.current().notes
    const id = this.current().panels[this.panel]?.id
    const notes = id ? all.filter((note: Note) => note.scope === 'page' || note.panelId === id) : all.slice()
    const focus = notes.findIndex((note: Note) => note.id === this.focusNote)
    if (focus > 0) notes.unshift(notes.splice(focus, 1)[0])
    return notes
  }

  @Builder
  private topBar() {
    Row({ space: 10 }) {
      Button('‹').fontSize(26).width(40).height(40).backgroundColor('#202836')
        .accessibilityText('返回').onClick(() => { this.onExit() })
      Column({ space: 3 }) {
        Text(this.chapter.title).fontWeight(FontWeight.Bold).fontSize(17).fontColor('#E8ECF3')
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.chapter.volume).fontSize(12).fontColor('#9AA6B8').maxLines(1)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button('笔记 ' + this.notes().length).fontSize(13).fontColor('#AFC7FF').height(38)
        .backgroundColor('#22304F').onClick(() => { this.focusNote = ''; this.showingNotes = true })
    }.width('100%').padding({ left: 8, right: 8 })
  }

  @Builder
  private languageChip(lang: string) {
    Button(lang ? langName(lang) : '并排对照')
      .backgroundColor(this.language === lang ? '#7AA2FF' : '#1F2530')
      .fontColor(this.language === lang ? '#0E1116' : '#D5DEEF').fontSize(14).height(36)
      .onClick(() => {
        this.language = lang
        this.save()
      })
  }

  @Builder
  private navigationBar() {
    Column({ space: 8 }) {
      Row({ space: 10 }) {
        Button('上一格').enabled(!!this.panelTarget(-1)).fontSize(14).backgroundColor('#22304F').height(38)
          .onClick(() => { this.move(this.panelTarget(-1)) })
        Button(this.panel < 0 ? '整页 · ' + this.current().panels.length + ' 格' :
          (this.panel + 1) + '/' + this.current().panels.length + ' 格 · 返回整页')
          .fontSize(13).fontColor('#AFC7FF').backgroundColor(Color.Transparent).layoutWeight(1)
          .enabled(this.current().panels.length > 0).height(40)
          .onClick(() => { this.move({ page: this.page, panel: this.panel < 0 ? 0 : -1 }) })
        Button('下一格').enabled(!!this.panelTarget(1)).fontSize(14).backgroundColor('#22304F').height(38)
          .onClick(() => { this.move(this.panelTarget(1)) })
      }.width('100%')
      Row({ space: 10 }) {
        Button('上一页').enabled(this.page > 0).fontSize(14).backgroundColor('#283246').height(38)
          .onClick(() => { this.move({ page: this.page - 1, panel: -1 }) })
        Text((this.page + 1) + ' / ' + this.chapter.pages.length).textAlign(TextAlign.Center)
          .fontWeight(FontWeight.Medium).fontSize(15).fontColor('#E8ECF3').layoutWeight(1)
        Button('下一页').enabled(this.page < this.chapter.pages.length - 1)
          .fontSize(14).backgroundColor('#283246').height(38)
          .onClick(() => { this.move({ page: this.page + 1, panel: -1 }) })
      }.width('100%')
    }.padding({ left: 8, right: 8 })
  }

  @Builder
  private noteList() {
    Column({ space: 12 }) {
      Row() {
        Text('第 ' + (this.page + 1) + ' 页 · 笔记').fontWeight(FontWeight.Bold).fontSize(20)
          .fontColor('#E8ECF3').layoutWeight(1)
        Button('回到阅读').fontSize(14).backgroundColor('#22304F').fontColor('#AFC7FF')
          .onClick(() => { this.showingNotes = false })
      }.width('100%')
      if (this.notes().length === 0) {
        Text('这里还没有笔记').layoutWeight(1).fontColor('#9AA6B8')
      } else {
        List({ space: 12 }) {
          ForEach(this.notes(), (note: Note) => {
            ListItem() {
              Column({ space: 8 }) {
                Text(this.noteLabel(note)).fontColor('#AFC7FF').fontSize(13).fontWeight(FontWeight.Medium)
                Text(note.text).copyOption(CopyOptions.LocalDevice).fontSize(16).lineHeight(25).fontColor('#E8ECF3')
                if (note.tags?.length) {
                  Text('#' + note.tags.join('   #')).fontSize(13).fontColor('#9AA6B8')
                }
              }.width('100%').alignItems(HorizontalAlign.Start).padding(16).borderRadius(14)
                .backgroundColor(note.id === this.focusNote ? '#22304F' : '#171B23')
            }
          }, (note: Note) => note.id)
        }.layoutWeight(1).width('100%')
      }
    }.width('100%').height('100%').padding(16)
  }

  private noteLabel(note: Note): string {
    const index = this.current().panels.findIndex(panel => panel.id === note.panelId)
    const scope = note.scope === 'page' ? '整页' : index < 0 ? '分格' : '第 ' + (index + 1) + ' 格'
    const type = note.type ?? 'background'
    const category = type.startsWith('lang:') ? langName(type.slice(5)) :
      type === 'background' ? '背景知识' : type === 'vocab' ? '生词' : type === 'rant' ? '吐槽' : type
    return scope + '  ·  ' + category
  }

  build() {
    Stack() {
      Column({ space: 8 }) {
        this.topBar()
        Scroll() {
          Row({ space: 8 }) {
            this.languageChip('')
            ForEach(this.chapter.languages, (lang: string) => { this.languageChip(lang) }, (lang: string) => lang)
          }
        }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')
        Row({ space: 3 }) {
          ForEach(pageLanes(this.chapter, this.page, this.panel, this.language), (lane: Lane) => {
            Artwork({
              lane: lane,
              onPin: (id: string) => { this.focusNote = id; this.showingNotes = true }
            })
          }, (lane: Lane) => lane.key)
        }.layoutWeight(1).width('100%')
        this.navigationBar()
      }.width('100%').height('100%').padding({ top: 10, bottom: 14, left: 5, right: 5 })
        .visibility(this.showingNotes ? Visibility.Hidden : Visibility.Visible)
      if (this.showingNotes) {
        this.noteList()
      }
    }.width('100%').height('100%')
  }
}
